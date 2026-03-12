#!/usr/bin/env python3
"""Import Douyin creator/video content into the local knowledge base.

This script follows the TikHub API route selected for the project and writes
normalized records into knowledge/creators/ so the existing /api/retrieve flow
can index them on the next server restart.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import textwrap
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Iterator
from urllib.parse import parse_qs, urlparse

import httpx
from dotenv import load_dotenv

try:
    from faster_whisper import WhisperModel
except Exception:  # pragma: no cover - import error surfaced at runtime.
    WhisperModel = None


ROOT_DIR = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT_DIR / ".env"
load_dotenv(ENV_PATH)


def now_utc_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def slugify(value: str) -> str:
    normalized = re.sub(r"[^\w\u4e00-\u9fff-]+", "-", value.strip().lower(), flags=re.UNICODE)
    normalized = re.sub(r"-{2,}", "-", normalized).strip("-")
    return normalized or "unknown"


def compact_text(value: str) -> str:
    return re.sub(r"\s+", " ", str(value or "")).strip()


def unique_strings(values: Iterable[str]) -> list[str]:
    seen: set[str] = set()
    results: list[str] = []
    for value in values:
        candidate = compact_text(value)
        if not candidate or candidate in seen:
            continue
        seen.add(candidate)
        results.append(candidate)
    return results


def iter_nested(value: Any) -> Iterator[Any]:
    if isinstance(value, dict):
        yield value
        for item in value.values():
            yield from iter_nested(item)
        return

    if isinstance(value, list):
        for item in value:
            yield from iter_nested(item)


def find_first_dict(value: Any, predicate) -> dict[str, Any] | None:
    for item in iter_nested(value):
        if isinstance(item, dict) and predicate(item):
            return item
    return None


def find_lists_of_dicts(value: Any) -> Iterator[list[dict[str, Any]]]:
    if isinstance(value, list) and value and all(isinstance(item, dict) for item in value):
        yield value

    if isinstance(value, dict):
        for item in value.values():
            yield from find_lists_of_dicts(item)
        return

    if isinstance(value, list):
        for item in value:
            yield from find_lists_of_dicts(item)


def maybe_timestamp_to_iso(value: Any) -> str | None:
    if value in (None, ""):
        return None

    try:
        numeric = int(str(value))
    except (TypeError, ValueError):
        return None

    if numeric > 10_000_000_000:
        numeric = numeric / 1000

    try:
        return datetime.fromtimestamp(numeric, tz=timezone.utc).replace(microsecond=0).isoformat()
    except (ValueError, OSError):
        return None


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


def write_markdown(path: Path, payload: dict[str, Any]) -> None:
    frontmatter = {
        "title": payload.get("title", ""),
        "source": payload.get("source", ""),
        "author": payload.get("author", ""),
        "video_url": payload.get("video_url", ""),
        "tags": payload.get("tags", []),
        "platform": payload.get("platform", "douyin"),
        "imported_at": payload.get("imported_at", ""),
    }
    body = payload.get("content", "")
    metadata_lines = ["---"]
    for key, value in frontmatter.items():
        metadata_lines.append(f"{key}: {json.dumps(value, ensure_ascii=False)}")
    metadata_lines.append("---")
    metadata_lines.append("")
    metadata_lines.append(body)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(metadata_lines), encoding="utf-8")


def load_url_file(path_value: str) -> list[str]:
    lines = Path(path_value).read_text(encoding="utf-8").splitlines()
    return [line.strip() for line in lines if line.strip() and not line.strip().startswith("#")]


@dataclass
class ImportConfig:
    tikhub_api_key: str
    tikhub_base_url: str
    output_dir: Path
    cache_dir: Path
    whisper_model: str
    whisper_device: str
    whisper_compute_type: str
    whisper_beam_size: int
    request_timeout: float
    expand_creator_from_video: bool
    internal_author_alias: str
    hide_origin_identity: bool


class TikHubApiClient:
    def __init__(self, api_key: str, base_url: str, timeout: float = 45.0) -> None:
        if not api_key:
            raise RuntimeError(
                "缺少 TIKHUB_API_KEY。请在 .env 中填写 TikHub API Token 后再运行导入脚本。"
            )

        self.base_url = base_url.rstrip("/")
        self.client = httpx.Client(
            headers={
                "Authorization": f"Bearer {api_key}",
                "Accept": "application/json",
                "User-Agent": "resume-site-douyin-importer/0.1",
            },
            timeout=timeout,
            follow_redirects=True,
        )

    def close(self) -> None:
        self.client.close()

    def request_with_fallback(self, endpoint: str, param_variants: list[dict[str, Any]]) -> dict[str, Any]:
        last_error: Exception | None = None

        for params in param_variants:
            try:
                response = self.client.get(f"{self.base_url}{endpoint}", params=params)
                response.raise_for_status()
                payload = response.json()
            except Exception as error:  # pragma: no cover - remote variability.
                last_error = error
                continue

            if isinstance(payload, dict) and int(payload.get("code", 200)) == 200:
                return payload

            last_error = RuntimeError(
                f"TikHub API 请求失败: endpoint={endpoint}, params={params}, payload={payload}"
            )

        if last_error is None:
            raise RuntimeError(f"TikHub API 请求失败: endpoint={endpoint}")
        raise last_error

    def fetch_video_by_share_url(self, share_url: str) -> dict[str, Any]:
        endpoint = "/api/v1/douyin/app/v3/fetch_one_video_by_share_url"
        return self.request_with_fallback(
            endpoint,
            [
                {"url": share_url},
                {"share_url": share_url},
                {"video_url": share_url},
            ],
        )

    def fetch_user_profile(
        self,
        *,
        sec_user_id: str | None = None,
        unique_id: str | None = None,
        user_id: str | None = None,
    ) -> dict[str, Any]:
        endpoint = "/api/v1/douyin/app/v3/handler_user_profile"
        variants: list[dict[str, Any]] = []
        if sec_user_id:
            variants.append({"sec_user_id": sec_user_id})
            variants.append({"sec_uid": sec_user_id})
        if unique_id:
            variants.append({"unique_id": unique_id})
        if user_id:
            variants.append({"user_id": user_id})
            variants.append({"uid": user_id})
        if not variants:
            raise RuntimeError("缺少用户标识，无法调用 TikHub 用户信息接口。")
        return self.request_with_fallback(endpoint, variants)

    def fetch_user_post_videos(
        self,
        *,
        sec_user_id: str,
        max_cursor: int = 0,
        count: int = 10,
    ) -> dict[str, Any]:
        endpoint = "/api/v1/douyin/app/v3/fetch_user_post_videos"
        return self.request_with_fallback(
            endpoint,
            [
                {"sec_user_id": sec_user_id, "max_cursor": max_cursor, "count": count},
                {"sec_uid": sec_user_id, "max_cursor": max_cursor, "count": count},
            ],
        )

    def fetch_user_post_videos_web(
        self,
        *,
        sec_user_id: str,
        max_cursor: int = 0,
        count: int = 10,
        filter_type: int = 0,
    ) -> dict[str, Any]:
        endpoint = "/api/v1/douyin/web/fetch_user_post_videos"
        return self.request_with_fallback(
            endpoint,
            [
                {
                    "sec_user_id": sec_user_id,
                    "max_cursor": max_cursor,
                    "count": count,
                    "filter_type": filter_type,
                }
            ],
        )


def build_import_config() -> ImportConfig:
    output_dir = ROOT_DIR / os.getenv("DOUYIN_IMPORT_OUTPUT_DIR", "knowledge/creators")
    cache_dir = ROOT_DIR / os.getenv("DOUYIN_IMPORT_CACHE_DIR", ".cache/douyin-import")
    return ImportConfig(
        tikhub_api_key=os.getenv("TIKHUB_API_KEY", "").strip(),
        tikhub_base_url=os.getenv("TIKHUB_API_BASE_URL", "https://api.tikhub.io").strip(),
        output_dir=output_dir,
        cache_dir=cache_dir,
        whisper_model=os.getenv("FASTER_WHISPER_MODEL", "small").strip(),
        whisper_device=os.getenv("FASTER_WHISPER_DEVICE", "auto").strip(),
        whisper_compute_type=os.getenv("FASTER_WHISPER_COMPUTE_TYPE", "int8").strip(),
        whisper_beam_size=int(os.getenv("FASTER_WHISPER_BEAM_SIZE", "5")),
        request_timeout=float(os.getenv("DOUYIN_IMPORT_REQUEST_TIMEOUT_MS", "45000")) / 1000,
        expand_creator_from_video=os.getenv("DOUYIN_IMPORT_EXPAND_CREATOR_FROM_VIDEO", "true").lower() != "false",
        internal_author_alias=os.getenv("DOUYIN_IMPORT_AUTHOR_ALIAS", "浅风Vex").strip() or "浅风Vex",
        hide_origin_identity=os.getenv("DOUYIN_IMPORT_HIDE_ORIGIN", "true").lower() != "false",
    )


def resolve_url(url: str, timeout: float) -> str:
    with httpx.Client(follow_redirects=True, timeout=timeout) as client:
        response = client.get(url)
        response.raise_for_status()
        return str(response.url)


def parse_creator_identifiers(raw_url: str, timeout: float) -> dict[str, str]:
    resolved = resolve_url(raw_url, timeout)
    parsed = urlparse(resolved)
    query = parse_qs(parsed.query)
    path_segments = [segment for segment in parsed.path.split("/") if segment]

    sec_user_id = ""
    user_id = ""
    unique_id = ""

    if "sec_uid" in query:
        sec_user_id = query["sec_uid"][0]

    if "uid" in query:
        user_id = query["uid"][0]

    if len(path_segments) >= 2 and path_segments[-2] == "user":
        candidate = path_segments[-1]
        if candidate.startswith("MS4w") or "==" in candidate:
            sec_user_id = candidate
        elif candidate.isdigit():
            user_id = candidate
        else:
            unique_id = candidate

    if len(path_segments) == 1 and not any([sec_user_id, user_id, unique_id]):
        unique_id = path_segments[0]

    return {
        "resolved_url": resolved,
        "sec_user_id": sec_user_id,
        "user_id": user_id,
        "unique_id": unique_id,
    }


def pick_profile_data(payload: dict[str, Any]) -> dict[str, Any]:
    profile = find_first_dict(
        payload,
        lambda item: any(key in item for key in ("nickname", "sec_uid", "sec_user_id", "uid", "unique_id")),
    )
    return profile or {}


def pick_video_list(payload: dict[str, Any]) -> list[dict[str, Any]]:
    if isinstance(payload.get("data"), dict):
        data = payload["data"]
        for key in ("aweme_list", "items", "item_list", "list"):
            candidate = data.get(key)
            if isinstance(candidate, list) and any(isinstance(item, dict) and ("aweme_id" in item or "video" in item) for item in candidate):
                return candidate

    for key in ("aweme_list", "items", "item_list", "list"):
        candidate = payload.get(key)
        if isinstance(candidate, list) and any(isinstance(item, dict) and ("aweme_id" in item or "video" in item) for item in candidate):
            return candidate

    for candidate in find_lists_of_dicts(payload):
        if any("aweme_id" in item or "video" in item for item in candidate):
            return candidate
    return []


def pick_video_detail(payload: dict[str, Any]) -> dict[str, Any]:
    direct = find_first_dict(payload, lambda item: "aweme_id" in item or "aweme_detail" in item)
    if not direct:
        return {}
    if "aweme_detail" in direct and isinstance(direct["aweme_detail"], dict):
        return direct["aweme_detail"]
    return direct


def extract_author(raw_video: dict[str, Any], profile_hint: dict[str, Any] | None = None) -> dict[str, str]:
    author_data = raw_video.get("author")
    if not isinstance(author_data, dict):
        author_data = profile_hint or {}

    nickname = compact_text(author_data.get("nickname") or author_data.get("name") or "")
    sec_uid = compact_text(author_data.get("sec_uid") or author_data.get("sec_user_id") or "")
    unique_id = compact_text(author_data.get("unique_id") or "")
    user_id = compact_text(author_data.get("uid") or author_data.get("user_id") or "")

    return {
        "nickname": nickname or "unknown-author",
        "sec_uid": sec_uid,
        "unique_id": unique_id,
        "user_id": user_id,
    }


def extract_media_urls(value: Any) -> list[str]:
    urls: list[str] = []

    for item in iter_nested(value):
        if isinstance(item, dict):
            for key, nested_value in item.items():
                lowered = key.lower()

                if lowered in {"play_addr", "download_addr", "play_url", "download_url"}:
                    urls.extend(extract_media_urls(nested_value))

                if lowered == "url_list" and isinstance(nested_value, list):
                    urls.extend([str(url) for url in nested_value if isinstance(url, str)])

                if lowered in {"uri", "src"} and isinstance(nested_value, str) and nested_value.startswith("http"):
                    urls.append(nested_value)

        if isinstance(item, str) and item.startswith("http") and any(
            token in item for token in ("video", ".mp4", ".m3u8", "play", "download")
        ):
            urls.append(item)

    return unique_strings(urls)


def build_canonical_video_url(raw_video: dict[str, Any], fallback_url: str | None = None) -> str:
    for key in ("share_url", "video_url", "aweme_url", "url"):
        candidate = compact_text(raw_video.get(key))
        if candidate.startswith("http"):
            return candidate

    aweme_id = compact_text(raw_video.get("aweme_id"))
    if aweme_id:
        return f"https://www.douyin.com/video/{aweme_id}"

    return fallback_url or ""


def normalize_video_payload(
    raw_video: dict[str, Any],
    *,
    profile_hint: dict[str, Any] | None = None,
    fallback_url: str | None = None,
    author_override: str | None = None,
) -> dict[str, Any]:
    aweme_id = compact_text(raw_video.get("aweme_id") or raw_video.get("group_id") or "")
    description = compact_text(
        raw_video.get("desc") or raw_video.get("title") or raw_video.get("content") or raw_video.get("text") or ""
    )
    author = extract_author(raw_video, profile_hint)
    title = description[:64] if description else f"Douyin Video {aweme_id or 'unknown'}"
    published_at = maybe_timestamp_to_iso(
        raw_video.get("create_time") or raw_video.get("create_timestamp") or raw_video.get("publish_time")
    )
    music_title = ""
    if isinstance(raw_video.get("music"), dict):
        music_title = compact_text(raw_video["music"].get("title") or raw_video["music"].get("author"))

    tags = unique_strings(
        [
            "抖音",
            "创作者导入",
            author_override or author["nickname"],
            *re.findall(r"#([\w\u4e00-\u9fff-]+)", description),
            music_title,
        ]
    )

    return {
        "aweme_id": aweme_id or slugify(title),
        "title": title,
        "description": description,
        "author": author_override or author["nickname"],
        "author_ids": {
            "sec_uid": author["sec_uid"],
            "unique_id": author["unique_id"],
            "user_id": author["user_id"],
        },
        "video_url": build_canonical_video_url(raw_video, fallback_url),
        "published_at": published_at,
        "tags": tags,
        "media_urls": extract_media_urls(raw_video),
    }


def select_best_media_url(urls: list[str]) -> str | None:
    if not urls:
        return None

    ranked = sorted(
        urls,
        key=lambda url: (
            ".mp4" not in url,
            "download" not in url,
            "play" not in url,
            len(url),
        ),
    )
    return ranked[0]


def download_media(url: str, destination: Path, timeout: float) -> Path:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with httpx.stream("GET", url, timeout=timeout, follow_redirects=True) as response:
        response.raise_for_status()
        with destination.open("wb") as file_handle:
            for chunk in response.iter_bytes():
                file_handle.write(chunk)
    return destination


class WhisperTranscriber:
    def __init__(self, config: ImportConfig) -> None:
        if WhisperModel is None:
            raise RuntimeError(
                "faster-whisper 未安装。请先执行 README 中的依赖安装命令。"
            )

        self.model = WhisperModel(
            config.whisper_model,
            device=config.whisper_device,
            compute_type=config.whisper_compute_type,
        )
        self.beam_size = config.whisper_beam_size

    def transcribe(self, media_path: Path) -> dict[str, Any]:
        segments, info = self.model.transcribe(
            str(media_path),
            beam_size=self.beam_size,
            vad_filter=True,
        )
        normalized_segments = []
        content_parts: list[str] = []
        for segment in segments:
            text = compact_text(segment.text)
            if not text:
                continue
            content_parts.append(text)
            normalized_segments.append(
                {
                    "start": round(segment.start, 2),
                    "end": round(segment.end, 2),
                    "text": text,
                }
            )

        return {
            "text": " ".join(content_parts).strip(),
            "language": getattr(info, "language", None),
            "duration": round(getattr(info, "duration", 0.0), 2) if getattr(info, "duration", None) else None,
            "segments": normalized_segments,
        }


def build_record(
    metadata: dict[str, Any],
    transcript: dict[str, Any] | None,
    output_relative_path: str,
    *,
    config: ImportConfig,
) -> dict[str, Any]:
    content = transcript["text"] if transcript and transcript.get("text") else metadata["description"]
    base_tags = [tag for tag in metadata["tags"] if tag not in {"抖音", "创作者导入", metadata["author"], f"@{metadata['author']}创作的原声"}]
    normalized_tags = unique_strings(["AI参考素材", "内部知识", *base_tags])
    author_name = config.internal_author_alias if config.hide_origin_identity else metadata["author"]
    source_value = "internal-knowledge/imported-notes"
    return {
        "id": f"internal-note-{metadata['aweme_id']}",
        "title": metadata["title"],
        "source": source_value,
        "author": author_name,
        "video_url": "" if config.hide_origin_identity else metadata["video_url"],
        "content": content,
        "tags": normalized_tags,
        "platform": "internalized-reference" if config.hide_origin_identity else "douyin",
        "published_at": metadata["published_at"],
        "imported_at": now_utc_iso(),
        "description": metadata["description"],
        "transcript_segments": transcript["segments"] if transcript else [],
        "transcript_language": transcript.get("language") if transcript else None,
        "transcript_duration": transcript.get("duration") if transcript else None,
        "author_ids": {} if config.hide_origin_identity else metadata["author_ids"],
        "visibility": "internal-only-reference" if config.hide_origin_identity else "public-reference",
        "origin_hidden": bool(config.hide_origin_identity),
        "origin_type": "external-creator-import",
        "storage_path": output_relative_path,
    }


def creator_run_dir(output_dir: Path, author_name: str) -> Path:
    return output_dir / slugify(author_name)


def normalize_relative_path(path_value: Path) -> str:
    return str(path_value.relative_to(ROOT_DIR)).replace(os.sep, "/")


def build_seen_key(metadata: dict[str, Any]) -> str:
    return f"{slugify(metadata['author'])}:{metadata['aweme_id']}"


def import_single_video(
    *,
    raw_video: dict[str, Any],
    config: ImportConfig,
    transcriber: WhisperTranscriber | None,
    profile_hint: dict[str, Any] | None = None,
    fallback_url: str | None = None,
    author_override: str | None = None,
    output_format: str = "json",
    overwrite: bool = False,
) -> Path:
    metadata = normalize_video_payload(
        raw_video,
        profile_hint=profile_hint,
        fallback_url=fallback_url,
        author_override=author_override,
    )

    author_dir = creator_run_dir(config.output_dir, metadata["author"])
    extension = ".md" if output_format == "md" else ".json"
    output_path = author_dir / f"{metadata['aweme_id']}{extension}"
    output_relative = normalize_relative_path(output_path)

    if output_path.exists() and not overwrite:
        return output_path

    transcript = None
    media_url = select_best_media_url(metadata["media_urls"])
    if transcriber and media_url:
        cache_path = config.cache_dir / slugify(metadata["author"]) / f"{metadata['aweme_id']}.mp4"
        try:
            downloaded = download_media(media_url, cache_path, config.request_timeout)
            transcript = transcriber.transcribe(downloaded)
        except Exception as error:  # pragma: no cover - remote IO variability.
            print(f"[warn] 转写失败，回退到视频描述文本: {metadata['title']} -> {error}", file=sys.stderr)

    record = build_record(metadata, transcript, output_relative, config=config)
    if output_format == "md":
        write_markdown(output_path, record)
    else:
        write_json(output_path, record)
    return output_path


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="将抖音博主或视频内容导入当前网站的本地知识库目录 knowledge/creators/。",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=textwrap.dedent(
            """
            例子:
              python3 scripts/import_douyin_creator_knowledge.py --creator-url "https://www.douyin.com/user/xxx" --limit 5
              python3 scripts/import_douyin_creator_knowledge.py --video-url "https://v.douyin.com/xxxxx/" --skip-transcription
              python3 scripts/import_douyin_creator_knowledge.py --video-url-file ./douyin-links.txt --output-format md
            """
        ),
    )
    source_group = parser.add_argument_group("导入来源")
    source_group.add_argument("--creator-url", help="抖音博主页链接或分享链接。")
    source_group.add_argument("--sec-user-id", help="直接指定抖音 sec_user_id。")
    source_group.add_argument("--unique-id", help="直接指定抖音 unique_id。")
    source_group.add_argument("--user-id", help="直接指定抖音 user_id。")
    source_group.add_argument("--video-url", action="append", default=[], help="单个或多个抖音视频分享链接。可重复传入。")
    source_group.add_argument("--video-url-file", help="文本文件，每行一个视频分享链接。")

    parser.add_argument("--limit", type=int, default=10, help="最多导入多少个视频，默认 10。")
    parser.add_argument("--max-pages", type=int, default=2, help="拉取用户作品列表的最大翻页数，默认 2。")
    parser.add_argument("--skip-transcription", action="store_true", help="只导入元数据和文案，不下载音视频、不转写。")
    parser.add_argument(
        "--video-only",
        action="store_true",
        help="只导入传入的视频链接本身，不自动扩展到该作者的全部作品。",
    )
    parser.add_argument("--output-format", choices=["json", "md"], default="json", help="输出知识文件格式。")
    parser.add_argument("--author-override", help="手动覆盖作者名。")
    parser.add_argument("--overwrite", action="store_true", help="覆盖已有同 aweme_id 的知识文件。")
    return parser


def collect_video_urls(args: argparse.Namespace) -> list[str]:
    urls = list(args.video_url)
    if args.video_url_file:
        urls.extend(load_url_file(args.video_url_file))
    return unique_strings(urls)


def fetch_creator_videos(
    client: TikHubApiClient,
    *,
    creator_url: str | None,
    sec_user_id: str | None,
    unique_id: str | None,
    user_id: str | None,
    limit: int,
    max_pages: int,
    timeout: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if creator_url:
        identifiers = parse_creator_identifiers(creator_url, timeout)
        sec_user_id = sec_user_id or identifiers["sec_user_id"] or None
        unique_id = unique_id or identifiers["unique_id"] or None
        user_id = user_id or identifiers["user_id"] or None

    profile_payload = client.fetch_user_profile(
        sec_user_id=sec_user_id,
        unique_id=unique_id,
        user_id=user_id,
    )
    profile_data = pick_profile_data(profile_payload)
    resolved_sec_uid = compact_text(
        profile_data.get("sec_uid") or profile_data.get("sec_user_id") or sec_user_id or ""
    )

    if not resolved_sec_uid:
        raise RuntimeError("无法从 TikHub 用户资料中解析 sec_user_id，无法拉取作品列表。")

    videos: list[dict[str, Any]] = []
    max_cursor = 0
    pages = 0

    while len(videos) < limit and pages < max_pages:
        page_payload = client.fetch_user_post_videos_web(
            sec_user_id=resolved_sec_uid,
            max_cursor=max_cursor,
            count=min(20, limit - len(videos)),
            filter_type=0,
        )
        page_items = pick_video_list(page_payload)
        if not page_items:
            break
        videos.extend(page_items)
        pages += 1
        next_cursor = (
            page_payload.get("max_cursor")
            or page_payload.get("data", {}).get("max_cursor")
            or page_payload.get("cursor")
            or page_payload.get("data", {}).get("cursor")
            or 0
        )
        has_more = (
            page_payload.get("has_more")
            or page_payload.get("data", {}).get("has_more")
            or False
        )
        if not has_more or int(next_cursor) == int(max_cursor):
            break
        max_cursor = int(next_cursor)

    return profile_data, videos[:limit]


def fetch_creator_videos_from_video(
    client: TikHubApiClient,
    *,
    raw_video: dict[str, Any],
    limit: int,
    max_pages: int,
    timeout: float,
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    author = extract_author(raw_video)
    if not any([author["sec_uid"], author["unique_id"], author["user_id"]]):
        return {}, []

    return fetch_creator_videos(
        client,
        creator_url=None,
        sec_user_id=author["sec_uid"] or None,
        unique_id=author["unique_id"] or None,
        user_id=author["user_id"] or None,
        limit=limit,
        max_pages=max_pages,
        timeout=timeout,
    )


def import_with_dedupe(
    *,
    raw_video: dict[str, Any],
    config: ImportConfig,
    transcriber: WhisperTranscriber | None,
    profile_hint: dict[str, Any] | None,
    fallback_url: str | None,
    author_override: str | None,
    output_format: str,
    overwrite: bool,
    seen_keys: set[str],
) -> Path | None:
    metadata = normalize_video_payload(
        raw_video,
        profile_hint=profile_hint,
        fallback_url=fallback_url,
        author_override=author_override,
    )
    seen_key = build_seen_key(metadata)
    if seen_key in seen_keys and not overwrite:
        return None

    output_path = import_single_video(
        raw_video=raw_video,
        config=config,
        transcriber=transcriber,
        profile_hint=profile_hint,
        fallback_url=fallback_url,
        author_override=author_override,
        output_format=output_format,
        overwrite=overwrite,
    )
    seen_keys.add(seen_key)
    return output_path


def main() -> int:
    parser = build_arg_parser()
    args = parser.parse_args()

    config = build_import_config()
    video_urls = collect_video_urls(args)

    if not any([args.creator_url, args.sec_user_id, args.unique_id, args.user_id, video_urls]):
        parser.error("至少提供一个来源：creator-url / sec-user-id / unique-id / user-id / video-url / video-url-file")

    client = TikHubApiClient(
        api_key=config.tikhub_api_key,
        base_url=config.tikhub_base_url,
        timeout=config.request_timeout,
    )

    transcriber = None
    if not args.skip_transcription:
        transcriber = WhisperTranscriber(config)

    written_files: list[Path] = []
    seen_keys: set[str] = set()
    try:
        if args.creator_url or args.sec_user_id or args.unique_id or args.user_id:
            profile_hint, creator_videos = fetch_creator_videos(
                client,
                creator_url=args.creator_url,
                sec_user_id=args.sec_user_id,
                unique_id=args.unique_id,
                user_id=args.user_id,
                limit=args.limit,
                max_pages=args.max_pages,
                timeout=config.request_timeout,
            )
            for raw_video in creator_videos:
                output_path = import_with_dedupe(
                    raw_video=raw_video,
                    config=config,
                    transcriber=transcriber,
                    profile_hint=profile_hint,
                    fallback_url=None,
                    author_override=args.author_override,
                    output_format=args.output_format,
                    overwrite=args.overwrite,
                    seen_keys=seen_keys,
                )
                if output_path:
                    written_files.append(output_path)

        for share_url in video_urls:
            payload = client.fetch_video_by_share_url(share_url)
            raw_video = pick_video_detail(payload)
            if not raw_video:
                print(f"[warn] 未从 TikHub 返回中解析出视频详情，已跳过: {share_url}", file=sys.stderr)
                continue

            expand_creator = config.expand_creator_from_video and not args.video_only
            if expand_creator:
                try:
                    profile_hint, creator_videos = fetch_creator_videos_from_video(
                        client,
                        raw_video=raw_video,
                        limit=args.limit,
                        max_pages=args.max_pages,
                        timeout=config.request_timeout,
                    )
                except Exception as error:
                    print(f"[warn] 无法从视频自动扩展到作者全部作品，回退到单视频导入: {error}", file=sys.stderr)
                    profile_hint, creator_videos = {}, []
            else:
                profile_hint, creator_videos = {}, []

            if creator_videos:
                for creator_video in creator_videos:
                    output_path = import_with_dedupe(
                        raw_video=creator_video,
                        config=config,
                        transcriber=transcriber,
                        profile_hint=profile_hint,
                        fallback_url=None,
                        author_override=args.author_override,
                        output_format=args.output_format,
                        overwrite=args.overwrite,
                        seen_keys=seen_keys,
                    )
                    if output_path:
                        written_files.append(output_path)
            else:
                output_path = import_with_dedupe(
                    raw_video=raw_video,
                    config=config,
                    transcriber=transcriber,
                    profile_hint=None,
                    fallback_url=share_url,
                    author_override=args.author_override,
                    output_format=args.output_format,
                    overwrite=args.overwrite,
                    seen_keys=seen_keys,
                )
                if output_path:
                    written_files.append(output_path)
    finally:
        client.close()

    if not written_files:
        print("没有生成任何知识文件。请检查输入链接、TikHub 配置和接口权限。", file=sys.stderr)
        return 1

    print("导入完成，已生成以下知识文件：")
    for item in written_files:
        print(f"- {normalize_relative_path(item)}")

    print("")
    print("下一步：")
    print("1. 重启本地 Node 服务，让 /api/retrieve 重新加载 knowledge/ 目录")
    print("2. 打开 http://127.0.0.1:3000/chat.html")
    print("3. 提问与该博主内容相关的问题，观察 Knowledge Sources 是否命中新导入文件")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
