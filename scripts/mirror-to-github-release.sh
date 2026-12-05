#!/usr/bin/env bash
set -euo pipefail

REPO="paradoxe35/wmb-table"
TAG="v1.0.0"
TMP_DIR="tmp/release-assets"
API="https://api.github.com"
UPLOAD_API="https://uploads.github.com"
FORCE_PUSH_BIBLE=0
FORCE_PUSH_BOOKS=0
FORCE_PUSH_LANGUAGES=0
BIBLES_ONLY=0
DRY_RUN=0
DOWNLOAD_DIR=""
EMPTY_BOOK_PACK_SIZE="0.00 MB"
USAGE="Usage: $0 [--force-push-bible] [--force-push-books] [--force-push-languages] [--bibles-only] [--dry-run] [--download-dir=DIR]"

for arg in "$@"; do
    case "$arg" in
        --force-push-bible)
            FORCE_PUSH_BIBLE=1
            ;;
        --force-push-books)
            FORCE_PUSH_BOOKS=1
            ;;
        --force-push-languages)
            FORCE_PUSH_LANGUAGES=1
            ;;
        --bibles-only)
            BIBLES_ONLY=1
            ;;
        --dry-run)
            DRY_RUN=1
            ;;
        --download-dir=?*)
            DOWNLOAD_DIR="${arg#--download-dir=}"
            ;;
        *)
            echo "ERROR: Unknown option: $arg" >&2
            echo "$USAGE" >&2
            exit 1
            ;;
    esac
done

if [ "$BIBLES_ONLY" -eq 1 ] && [ "$FORCE_PUSH_LANGUAGES" -eq 1 ]; then
    echo "ERROR: --bibles-only and --force-push-languages cannot be combined" >&2
    exit 1
fi

# Packs in a directory the caller chose, or fetched by a dry run, are kept so a later run reuses them.
KEEP_LANGUAGE_DOWNLOADS=0
if [ -n "$DOWNLOAD_DIR" ] || [ "$DRY_RUN" -eq 1 ]; then
    KEEP_LANGUAGE_DOWNLOADS=1
fi
DOWNLOAD_DIR="${DOWNLOAD_DIR:-$TMP_DIR}"

# --- Prerequisites -----------------------------------------------------------

if [ -z "${GITHUB_TOKEN:-}" ]; then
    echo "GitHub personal access token required (repo scope)."
    echo "Create one at https://github.com/settings/tokens"
    read -rsp "Enter token: " GITHUB_TOKEN
    echo ""
    if [ -z "$GITHUB_TOKEN" ]; then
        echo "ERROR: No token provided." >&2
        exit 1
    fi
fi

REQUIRED_COMMANDS="curl jq"
if [ "$FORCE_PUSH_LANGUAGES" -eq 1 ]; then
    REQUIRED_COMMANDS="$REQUIRED_COMMANDS unzip node column"
fi

for cmd in $REQUIRED_COMMANDS; do
    if ! command -v "$cmd" &>/dev/null; then
        echo "ERROR: $cmd is required but not found" >&2
        exit 1
    fi
done

AUTH_HEADER="Authorization: token $GITHUB_TOKEN"

# --- Ensure release exists ---------------------------------------------------

echo "Checking release $TAG..."
RELEASE_JSON=$(curl --silent --fail-with-body \
    -H "$AUTH_HEADER" \
    "$API/repos/$REPO/releases/tags/$TAG" 2>/dev/null || echo "")

if [ -z "$RELEASE_JSON" ] || echo "$RELEASE_JSON" | jq -e '.message' &>/dev/null; then
    if [ "$DRY_RUN" -eq 1 ]; then
        echo "ERROR: Release $TAG not found (a dry run does not create it)" >&2
        exit 1
    fi
    echo "Creating release $TAG..."
    RELEASE_JSON=$(curl --silent --fail-with-body \
        -H "$AUTH_HEADER" \
        -H "Content-Type: application/json" \
        -X POST "$API/repos/$REPO/releases" \
        -d "{\"tag_name\":\"$TAG\",\"name\":\"$TAG\",\"body\":\"Language pack assets\"}")
fi

RELEASE_ID=$(echo "$RELEASE_JSON" | jq -r '.id')
if [ "$RELEASE_ID" = "null" ] || [ -z "$RELEASE_ID" ]; then
    echo "ERROR: Could not get release ID" >&2
    echo "$RELEASE_JSON" >&2
    exit 1
fi

echo "Release ID: $RELEASE_ID"

# --- Get existing assets for idempotency -------------------------------------

# Prints every asset as {id, name, size, digest, url}; GitHub returns at most 100 per page.
fetch_release_assets() {
    local assets="[]" page=1 page_assets
    while true; do
        page_assets=$(curl --silent \
            -H "$AUTH_HEADER" \
            "$API/repos/$REPO/releases/$RELEASE_ID/assets?per_page=100&page=$page")
        if ! echo "$page_assets" | jq -e 'type == "array"' &>/dev/null; then
            echo "ERROR: Could not list release assets: $page_assets" >&2
            return 1
        fi
        if [ "$(echo "$page_assets" | jq 'length')" -eq 0 ]; then break; fi
        assets=$({
            echo "$assets"
            echo "$page_assets" | jq -c '[.[] | {id, name, size, digest, url}]'
        } | jq -c -s 'add')
        ((page++))
    done
    echo "$assets"
}

echo "Fetching existing release assets..."
ASSETS_JSON=$(fetch_release_assets) || exit 1
EXISTING_ASSETS=$(echo "$ASSETS_JSON" | jq -r '.[].name')
echo "Found $(echo "$ASSETS_JSON" | jq length) existing assets"

uploaded=0
replaced=0
skipped=0
failed=0

if [ "$DRY_RUN" -eq 1 ]; then
    echo "Dry run: nothing on the release will change."
fi

mkdir -p "$TMP_DIR" "$DOWNLOAD_DIR"

upload_file() {
    local file_path="$1"
    local file_name
    file_name=$(basename "$file_path")
    local content_type="${2:-application/octet-stream}"

    if echo "$EXISTING_ASSETS" | grep -qxF "$file_name"; then
        echo "  SKIP $file_name (already uploaded)"
        ((skipped++)) || true
        return 0
    fi

    if [ "$DRY_RUN" -eq 1 ]; then
        echo "  DRY-RUN would upload $file_name"
        return 0
    fi

    local response
    response=$(curl --silent --fail-with-body \
        -H "$AUTH_HEADER" \
        -H "Content-Type: $content_type" \
        -X POST \
        --data-binary @"$file_path" \
        "$UPLOAD_API/repos/$REPO/releases/$RELEASE_ID/assets?name=$file_name" 2>&1)

    if echo "$response" | jq -e '.id' &>/dev/null; then
        echo "  UPLOADED $file_name"
        ((uploaded++)) || true
        return 0
    else
        echo "  FAIL upload $file_name: $response" >&2
        ((failed++)) || true
        return 1
    fi
}

remove_existing_asset_name() {
    local file_name="$1"
    EXISTING_ASSETS=$(printf '%s\n' "$EXISTING_ASSETS" | grep -vxF "$file_name" || true)
}

delete_release_asset_by_name() {
    local file_name="$1"
    local assets asset_id
    if ! assets=$(fetch_release_assets); then
        ((failed++)) || true
        return 1
    fi
    asset_id=$(echo "$assets" | jq -r --arg name "$file_name" 'first(.[] | select(.name == $name) | .id) // empty')

    if [ -z "$asset_id" ]; then
        return 0
    fi

    if [ "$DRY_RUN" -eq 1 ]; then
        echo "  DRY-RUN would delete $file_name (asset $asset_id) before uploading it again"
        remove_existing_asset_name "$file_name"
        return 0
    fi

    echo "  Replacing existing $file_name (asset $asset_id)..."
    local status
    status=$(curl --silent --output /dev/null --write-out '%{http_code}' -X DELETE -H "$AUTH_HEADER" \
        "$API/repos/$REPO/releases/assets/$asset_id") || status="000"
    if [[ "$status" != 2* ]]; then
        echo "  FAIL delete $file_name (HTTP $status); not uploading it again" >&2
        ((failed++)) || true
        return 1
    fi
    remove_existing_asset_name "$file_name"
}

# The old asset is deleted only once the new copy is downloaded.
mirror_remote_file() {
    local file_name="$1"
    local url="$2"
    local force="${3:-0}"

    if [ "$force" -ne 1 ] && echo "$EXISTING_ASSETS" | grep -qxF "$file_name"; then
        echo "  SKIP (already uploaded)"
        ((skipped++)) || true
        return 0
    fi

    if [ "$DRY_RUN" -eq 1 ]; then
        echo "  DRY-RUN would download $url and upload it as $file_name"
        return 0
    fi

    local local_path="$TMP_DIR/$file_name"

    if curl --fail --progress-bar --show-error --retry 3 --location -o "$local_path" "$url"; then
        if [ "$force" -ne 1 ] || delete_release_asset_by_name "$file_name"; then
            upload_file "$local_path" || true
        fi
        rm -f "$local_path"
    else
        echo "  FAIL download from $url" >&2
        ((failed++)) || true
    fi
}

# --- Replace language packs (--force-push-languages) -------------------------

LANGUAGE_REPORT=($'code\trelease size\tnew size\tdocs\tsearch\taction')
VERIFY_RESULT=""
RESPONSE_FILE=$(mktemp)
trap 'rm -f "$RESPONSE_FILE"' EXIT

sha256_of() {
    if command -v sha256sum &>/dev/null; then
        sha256sum "$1" | cut -d' ' -f1
    else
        shasum -a 256 "$1" | cut -d' ' -f1
    fi
}

file_size_of() {
    wc -c <"$1" | tr -d ' '
}

asset_by_name() {
    echo "$ASSETS_JSON" | jq -c --arg name "$1" 'first(.[] | select(.name == $name)) // empty'
}

asset_field() {
    if [ -n "$1" ]; then echo "$1" | jq -r ".$2 // empty"; fi
}

# Same size and sha256 digest means the release already holds this exact file.
# Assets uploaded before GitHub added digests are downloaded and hashed instead.
asset_has_content() {
    local asset="$1" size="$2" sha="$3"
    [ -n "$asset" ] || return 1
    [ "$(asset_field "$asset" size)" = "$size" ] || return 1

    local digest
    digest=$(asset_field "$asset" digest)
    if [ -n "$digest" ]; then
        [ "$digest" = "sha256:$sha" ]
        return
    fi

    local download remote_sha
    download=$(mktemp "$DOWNLOAD_DIR/.asset-check.XXXXXX")
    if ! curl --silent --fail --location -H "$AUTH_HEADER" -H "Accept: application/octet-stream" \
        -o "$download" "$(asset_field "$asset" url)"; then
        rm -f "$download"
        return 1
    fi
    remote_sha=$(sha256_of "$download")
    rm -f "$download"
    [ "$remote_sha" = "$sha" ]
}

upstream_content_length() {
    curl --silent --head --fail --location "$1" |
        tr -d '\r' | awk 'tolower($1) == "content-length:" { size = $2 } END { print size }'
}

download_language_pack() {
    local url="$1" path="$2"

    if [ -s "$path" ] && [ "$(upstream_content_length "$url")" = "$(file_size_of "$path")" ]; then
        echo "  Reusing downloaded $path"
        return 0
    fi

    rm -f "$path.verified"
    curl --fail --progress-bar --show-error --retry 3 --location -o "$path.part" "$url" &&
        mv "$path.part" "$path"
}

# Opens the pack the way the app installs it: the zip root is a Tantivy index (meta.json and segments).
verify_language_pack() {
    local path="$1" sha="$2"
    local cache="$path.verified"

    if [ -f "$cache" ] && [ "$(head -n 1 "$cache")" = "$sha" ]; then
        VERIFY_RESULT=$(tail -n 1 "$cache")
        return 0
    fi

    if [ ! -s "$path" ]; then
        VERIFY_RESULT='{"ok":false,"reason":"empty file"}'
        return 1
    fi
    if ! unzip -tqq "$path" &>/dev/null; then
        VERIFY_RESULT='{"ok":false,"reason":"not a valid zip"}'
        return 1
    fi

    local extract_dir status=0
    extract_dir=$(mktemp -d "$DOWNLOAD_DIR/.verify.XXXXXX")
    if unzip -qq "$path" -d "$extract_dir" &>/dev/null; then
        VERIFY_RESULT=$(node scripts/verify-language-index.mjs "$extract_dir" 2>/dev/null) || status=1
    else
        VERIFY_RESULT='{"ok":false,"reason":"zip does not extract"}'
        status=1
    fi
    rm -rf "$extract_dir"

    if [ -z "$VERIFY_RESULT" ]; then
        VERIFY_RESULT='{"ok":false,"reason":"index check crashed"}'
        status=1
    fi
    if [ "$status" -eq 0 ]; then
        printf '%s\n%s\n' "$sha" "$VERIFY_RESULT" >"$cache"
    fi
    return "$status"
}

# WRITE_STATUS keeps the last HTTP status; 000 means no answer, so the write may or may not have happened.
WRITE_STATUS=""

github_write() {
    local method="$1" url="$2" body="${3:-}"
    local args=(--silent --output "$RESPONSE_FILE" --write-out '%{http_code}' -X "$method" -H "$AUTH_HEADER")
    if [ -n "$body" ]; then
        args+=(-H "Content-Type: application/json" -d "$body")
    fi
    : >"$RESPONSE_FILE"
    WRITE_STATUS=$(curl "${args[@]}" "$url") || WRITE_STATUS="000"
    [[ "$WRITE_STATUS" == 2* ]]
}

write_outcome_unknown() {
    [[ "$WRITE_STATUS" == 000 || "$WRITE_STATUS" == 2* ]]
}

# Describes the release after a failed write: unchanged when GitHub refused it, unknown when it never answered.
release_state_after_failure() {
    if write_outcome_unknown; then
        echo "no answer from GitHub (HTTP $WRITE_STATUS), so the release state is unknown; re-run to check and finish"
    else
        echo "GitHub refused it (HTTP $WRITE_STATUS); $1"
    fi
}

delete_asset() {
    github_write DELETE "$API/repos/$REPO/releases/assets/$1"
}

rename_asset() {
    local asset_id="$1" new_name="$2"
    github_write PATCH "$API/repos/$REPO/releases/assets/$asset_id" \
        "$(jq -c -n --arg name "$new_name" '{name: $name}')" &&
        [ "$(jq -r '.name // empty' "$RESPONSE_FILE")" = "$new_name" ]
}

# Sets UPLOADED_ID once GitHub reports the full size (and the same digest, when it gives one).
UPLOADED_ID=""

upload_asset_as() {
    local path="$1" name="$2" size="$3" sha="$4"
    UPLOADED_ID=""
    : >"$RESPONSE_FILE"
    WRITE_STATUS=$(curl --silent --output "$RESPONSE_FILE" --write-out '%{http_code}' \
        -H "$AUTH_HEADER" \
        -H "Content-Type: application/octet-stream" \
        -X POST \
        --data-binary @"$path" \
        "$UPLOAD_API/repos/$REPO/releases/$RELEASE_ID/assets?name=$name") || WRITE_STATUS="000"
    [[ "$WRITE_STATUS" == 2* ]] || return 1

    local uploaded_size uploaded_digest
    uploaded_size=$(jq -r '.size // empty' "$RESPONSE_FILE")
    uploaded_digest=$(jq -r '.digest // empty' "$RESPONSE_FILE")
    [ "$uploaded_size" = "$size" ] || return 1
    if [ -n "$uploaded_digest" ] && [ "$uploaded_digest" != "sha256:$sha" ]; then return 1; fi
    UPLOADED_ID=$(jq -r '.id' "$RESPONSE_FILE")
}

upload_failure_details() {
    if [[ "$WRITE_STATUS" == 2* ]]; then
        echo "GitHub stored a different size or digest; "
    elif [ -s "$RESPONSE_FILE" ]; then
        echo "$(head -c 300 "$RESPONSE_FILE"); "
    fi
}

remove_leftover_asset() {
    local asset="$1"
    [ -n "$asset" ] || return 0
    local name
    name=$(asset_field "$asset" name)
    if [ "$DRY_RUN" -eq 1 ]; then
        echo "  DRY-RUN would delete leftover $name"
    elif delete_asset "$(asset_field "$asset" id)"; then
        echo "  Deleted leftover $name"
    else
        echo "  WARN could not delete leftover $name; the next run retries" >&2
    fi
}

record_language() {
    local code="$1" release_size="$2" new_size="$3" action="$4"
    local docs search line
    docs=$(echo "$VERIFY_RESULT" | jq -r '.docs // "-"' 2>/dev/null || echo "-")
    search=$(echo "$VERIFY_RESULT" |
        jq -r 'if .ok then "\(.term): \(.hits) hits" else "FAILED: \(.reason)" end' 2>/dev/null || echo "-")
    printf -v line '%s\t%s\t%s\t%s\t%s\t%s' "$code" "${release_size:--}" "${new_size:--}" \
        "${docs:--}" "${search:--}" "$action"
    LANGUAGE_REPORT+=("$line")
}

# The old asset is renamed aside, not deleted, until the new one holds the real name,
# so the release never loses both. A re-run picks up from any step that failed.
swap_in_uploaded_pack() {
    local file_name="$1" temp_id="$2" current="$3" backup="$4" backup_name="$5" temp_name="$6"
    local current_id="" backup_id=""

    if [ -n "$current" ]; then
        current_id=$(asset_field "$current" id)
        if [ -n "$backup" ] && ! delete_asset "$(asset_field "$backup" id)"; then
            echo "  FAIL deleting stale $backup_name: $(release_state_after_failure "$file_name unchanged, $temp_name kept for the next run")" >&2
            return 1
        fi
        if ! rename_asset "$current_id" "$backup_name"; then
            echo "  FAIL moving $file_name aside: $(release_state_after_failure "$file_name unchanged, $temp_name kept for the next run")" >&2
            return 1
        fi
        backup_id="$current_id"
    elif [ -n "$backup" ]; then
        backup_id=$(asset_field "$backup" id)
    fi

    if ! rename_asset "$temp_id" "$file_name"; then
        if write_outcome_unknown; then
            echo "  FAIL renaming $temp_name: $(release_state_after_failure "")" >&2
        elif [ -n "$current_id" ] && rename_asset "$current_id" "$file_name"; then
            echo "  FAIL renaming $temp_name; old $file_name restored, re-run to retry" >&2
        else
            echo "  FAIL renaming $temp_name; old pack is $backup_name, new pack is $temp_name, re-run to finish" >&2
        fi
        return 1
    fi

    if [ -n "$backup_id" ] && ! delete_asset "$backup_id"; then
        echo "  WARN could not delete $backup_name; the next run removes it" >&2
    fi
    return 0
}

replace_language_pack() {
    local code="$1" file_name="$2" url="$3"
    local path="$DOWNLOAD_DIR/$file_name"
    local temp_name="${file_name%.zip}.uploading.zip"
    local backup_name="${file_name%.zip}.previous.zip"
    local current temp backup release_size
    current=$(asset_by_name "$file_name")
    temp=$(asset_by_name "$temp_name")
    backup=$(asset_by_name "$backup_name")
    release_size=$(asset_field "$current" size)
    VERIFY_RESULT=""

    if ! download_language_pack "$url" "$path"; then
        echo "  FAIL download from $url; release asset kept" >&2
        ((failed++)) || true
        record_language "$code" "$release_size" "" "download failed, kept"
        return 0
    fi

    local sha size
    sha=$(sha256_of "$path")
    size=$(file_size_of "$path")

    if ! verify_language_pack "$path" "$sha"; then
        echo "  FAIL verify: $(echo "$VERIFY_RESULT" | jq -r '.reason' 2>/dev/null); release asset kept" >&2
        rm -f "$path"
        ((failed++)) || true
        record_language "$code" "$release_size" "$size" "verify failed, kept"
        return 0
    fi
    echo "  Verified: $VERIFY_RESULT"

    if asset_has_content "$current" "$size" "$sha"; then
        echo "  SKIP (release already has this file)"
        remove_leftover_asset "$temp"
        remove_leftover_asset "$backup"
        ((skipped++)) || true
        record_language "$code" "$release_size" "$size" "same, skip"
        return 0
    fi

    local action="replace"
    if [ -z "$current" ]; then action="upload"; fi

    if [ "$DRY_RUN" -eq 1 ]; then
        echo "  DRY-RUN would $action $file_name (${release_size:-none} -> $size bytes)"
        if [ -n "$temp" ]; then echo "  DRY-RUN found leftover $temp_name"; fi
        if [ -n "$backup" ]; then echo "  DRY-RUN found leftover $backup_name"; fi
        record_language "$code" "$release_size" "$size" "would $action"
        return 0
    fi

    local temp_id
    if asset_has_content "$temp" "$size" "$sha"; then
        temp_id=$(asset_field "$temp" id)
        echo "  Reusing uploaded $temp_name"
    else
        if [ -n "$temp" ] && ! delete_asset "$(asset_field "$temp" id)"; then
            echo "  FAIL deleting stale $temp_name: $(release_state_after_failure "$file_name unchanged")" >&2
            ((failed++)) || true
            record_language "$code" "$release_size" "$size" "failed, kept"
            return 0
        fi
        if ! upload_asset_as "$path" "$temp_name" "$size" "$sha"; then
            echo "  FAIL upload $temp_name: $(upload_failure_details)$(release_state_after_failure "$file_name unchanged")" >&2
            ((failed++)) || true
            record_language "$code" "$release_size" "$size" "upload failed, kept"
            return 0
        fi
        temp_id="$UPLOADED_ID"
    fi

    if ! swap_in_uploaded_pack "$file_name" "$temp_id" "$current" "$backup" "$backup_name" "$temp_name"; then
        ((failed++)) || true
        record_language "$code" "$release_size" "$size" "swap failed, re-run"
        return 0
    fi

    echo "  REPLACED $file_name"
    ((replaced++)) || true
    record_language "$code" "$release_size" "$size" "${action}d"
    if [ "$KEEP_LANGUAGE_DOWNLOADS" -eq 0 ]; then
        rm -f "$path" "$path.verified"
    fi
}

# --- Download and upload language index files --------------------------------

if [ "$BIBLES_ONLY" -eq 1 ]; then
    echo ""
    echo "Sermon and book packs are left alone with --bibles-only."
else
    echo ""
    echo "=== Language index files ==="

    LANG_JSON=$(node scripts/extract-language-files.mjs 2>/dev/null)
    LANG_COUNT=$(echo "$LANG_JSON" | jq length)

    echo "Found $LANG_COUNT languages in data.sqlite"
    echo ""

    for i in $(seq 0 $((LANG_COUNT - 1))); do
        FILE_NAME=$(echo "$LANG_JSON" | jq -r ".[$i].fileName")
        URL=$(echo "$LANG_JSON" | jq -r ".[$i].url")
        CODE=$(echo "$LANG_JSON" | jq -r ".[$i].code")

        echo "[$((i + 1))/$LANG_COUNT] $CODE ($FILE_NAME)"
        if [ "$FORCE_PUSH_LANGUAGES" -eq 1 ]; then
            replace_language_pack "$CODE" "$FILE_NAME" "$URL"
        else
            mirror_remote_file "$FILE_NAME" "$URL"
        fi
    done

    if [ "$FORCE_PUSH_LANGUAGES" -eq 1 ]; then
        echo ""
        echo "Language packs:"
        printf '%s\n' "${LANGUAGE_REPORT[@]}" | column -t -s $'\t'
    fi
fi

if [ "$FORCE_PUSH_LANGUAGES" -eq 1 ]; then
    echo ""
    echo "Book and Bible assets are left alone with --force-push-languages."
else
    if [ "$BIBLES_ONLY" -eq 0 ]; then
        # --- Download and upload book text packs -------------------------------------

        echo ""
        echo "=== Book text packs ==="

        BOOKS_JSON=$(node scripts/extract-language-files.mjs --books 2>/dev/null)
        BOOKS_COUNT=$(echo "$BOOKS_JSON" | jq length)

        echo "Found $BOOKS_COUNT book text packs in books.sqlite"
        if [ "$FORCE_PUSH_BOOKS" -eq 1 ]; then
            echo "  Force push enabled for book text packs."
        fi
        echo ""

        for i in $(seq 0 $((BOOKS_COUNT - 1))); do
            FILE_NAME=$(echo "$BOOKS_JSON" | jq -r ".[$i].fileName")
            URL=$(echo "$BOOKS_JSON" | jq -r ".[$i].url")
            CODE=$(echo "$BOOKS_JSON" | jq -r ".[$i].code")
            FILE_SIZE=$(echo "$BOOKS_JSON" | jq -r ".[$i].fileSize")

            echo "[$((i + 1))/$BOOKS_COUNT] $CODE ($FILE_NAME, $FILE_SIZE)"

            # Upstream lists these at 0.00 MB: the zip holds an index with no segments, so no text.
            if [ "$FILE_SIZE" = "$EMPTY_BOOK_PACK_SIZE" ]; then
                echo "  SKIP (empty pack upstream)"
                ((skipped++)) || true
                continue
            fi

            mirror_remote_file "$FILE_NAME" "$URL" "$FORCE_PUSH_BOOKS"
        done
    fi

    # --- Upload Bible database files ---------------------------------------------

    BIBLE_DIR="build/bibles"

    echo ""
    echo "=== Bible database files ==="

    if [ -d "$BIBLE_DIR" ]; then
        failed_before_bibles=$failed

        if [ "$FORCE_PUSH_BIBLE" -eq 1 ]; then
            echo "  Force push enabled for Bible SQLite assets."
        fi

        for bible_file in "$BIBLE_DIR"/*.sqlite; do
            [ -f "$bible_file" ] || continue
            if [ "$FORCE_PUSH_BIBLE" -ne 1 ] || delete_release_asset_by_name "$(basename "$bible_file")"; then
                upload_file "$bible_file" || true
            fi
        done

        # The app caches the index for a day, so it must never list a file the release lacks.
        INDEX_FILE="$BIBLE_DIR/bible-index.json"
        if [ -f "$INDEX_FILE" ]; then
            if [ "$failed" -ne "$failed_before_bibles" ]; then
                echo "  KEEP bible-index.json: a Bible file failed, the index is not replaced"
            elif delete_release_asset_by_name "bible-index.json"; then
                upload_file "$INDEX_FILE" "application/json" || true
            fi
        fi
    else
        echo "  No Bible files found in $BIBLE_DIR"
        echo "  Run: node scripts/build-bible-db.mjs"
    fi
fi

# --- Summary -----------------------------------------------------------------

echo ""
echo "=== Summary ==="
echo "  Uploaded: $uploaded"
echo "  Replaced: $replaced"
echo "  Skipped:  $skipped"
echo "  Failed:   $failed"

if [ "$failed" -gt 0 ]; then
    echo ""
    echo "Some files failed. Re-run the script to retry (idempotent)."
    exit 1
fi
