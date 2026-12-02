#!/usr/bin/env bash
# Verify the prerendered shell: the chrome must sit in the first flush of every
# prerendered document, not in a segment streamed in afterwards. A <Suspense>
# above the header — or a request-time read awaited there — makes the shell
# prerender empty, and since the layout's boundaries have no fallback the page
# paints blank white until the server responds. See AGENTS.md, "The prerendered
# shell".
#
# The page's own content must be in place too: the first <h1> may not come after
# </main> or inside a streamed segment. A <Suspense> around a page body does
# that even when the body resolved at build time, because React moves a resolved
# boundary into a hidden segment once the document passes 12,800 bytes, and a
# crawler that runs no scripts then reads an empty <main>. See AGENTS.md,
# "Prerendered catalog pages".
#
# A product page may not pass 1 MB: Googlebot reads only the first 2 MB of a document, and a product with
# many variants can carry each one's data into the page. See AGENTS.md, "Prerendered catalog pages".
#
# Usage: scripts/check-shell.sh [file-or-url ...]   (default: .next/server/app/**/*.html)
#        YNS_SHELL_CHECK=warn   report failures, exit 0
#        YNS_SHELL_CHECK=off    skip the check entirely

set -euo pipefail
export LC_ALL=C

MODE="${YNS_SHELL_CHECK:-on}"
if [ "$MODE" = "off" ]; then
	exit 0
fi

BUILD_DIR=".next/server/app"
FETCH_DIR=''

cleanup() {
	[ -n "$FETCH_DIR" ] && rm -rf "$FETCH_DIR"
	return 0
}
trap cleanup EXIT

TARGETS=()
if [ "$#" -gt 0 ]; then
	TARGETS=("$@")
else
	if [ ! -d "$BUILD_DIR" ]; then
		printf 'check-shell: no %s — run `bun next build` first.\n' "$BUILD_DIR" >&2
		exit 1
	fi
	while IFS= read -r f; do
		TARGETS+=("$f")
	done < <(find "$BUILD_DIR" -name '*.html' | sort)
fi

MAX_PRODUCT_BYTES=1048576
CHECKED=0
FAILED=0

for TARGET in ${TARGETS+"${TARGETS[@]}"}; do
	LABEL="${TARGET#"$BUILD_DIR"/}"
	FILE="$TARGET"

	case "$TARGET" in
		http://* | https://*)
			# The static shell is the first flush of the live response too, so the
			# same rule applies to a deployed URL.
			[ -n "$FETCH_DIR" ] || FETCH_DIR="$(mktemp -d)"
			FILE="$FETCH_DIR/$(tr -c 'A-Za-z0-9' '_' <<<"$TARGET")"
			if ! curl -sS -o "$FILE" "$TARGET"; then
				printf 'FAIL  %s  could not be fetched\n' "$LABEL"
				FAILED=$((FAILED + 1))
				continue
			fi
			;;
		*)
			if [ ! -f "$FILE" ]; then
				printf 'FAIL  %s  no such file\n' "$LABEL"
				FAILED=$((FAILED + 1))
				continue
			fi
			;;
	esac

	# Error documents (_global-error, and routes that resolved to notFound() while
	# prerendering) replace the root layout by design, so they carry no chrome and
	# are not shells to measure.
	if grep -q 'id="__next_error__"' "$FILE"; then
		printf 'skip  %s  error document (no root layout)\n' "$LABEL"
		continue
	fi

	# An empty file is not a shell, so nothing serves it, but only two kinds are meant to be empty: a `[param].html`
	# whose route awaits `params` above any Suspense boundary and lists its known addresses in generateStaticParams
	# (lib/catalog-paths.ts), so those prerender in full and an unlisted one renders on its first request; and a route
	# whose page exports `instant = false` (search, the `…-filtered` listings) and renders in full per request. Both send
	# the chrome first at request time. Any other empty shell is the regression this check exists for.
	if [ ! -s "$FILE" ]; then
		ROUTE="${LABEL%.html}"
		PAGE="$(find app -path "*/${ROUTE}/page.tsx" 2>/dev/null | head -n1)"
		if [[ "$ROUTE" == *"["* ]]; then
			printf 'skip  %s  no fallback shell (unlisted params render on request)\n' "$LABEL"
			continue
		elif [ -n "$PAGE" ] && grep -q 'export const instant = false' "$PAGE"; then
			printf 'skip  %s  instant = false (renders in full per request)\n' "$LABEL"
			continue
		fi
	fi

	CHECKED=$((CHECKED + 1))
	# One document is often a single line, so -m1 alone still yields every match on it.
	HEADER_AT="$(grep -b -o -m1 -E '<header|role="banner"' "$FILE" | cut -d: -f1 | head -n1 || true)"
	STREAM_AT="$(grep -b -o -m1 '<div hidden id="S:' "$FILE" | cut -d: -f1 | head -n1 || true)"
	MAIN_END_AT="$(grep -b -o -m1 '</main>' "$FILE" | cut -d: -f1 | head -n1 || true)"
	H1_AT="$(grep -b -o -m1 '<h1' "$FILE" | cut -d: -f1 | head -n1 || true)"
	SIZE="$(wc -c <"$FILE" | tr -d ' ')"

	if [ -z "$HEADER_AT" ]; then
		printf 'FAIL  %s  no chrome in the prerendered shell\n' "$LABEL"
		FAILED=$((FAILED + 1))
	elif [ -n "$STREAM_AT" ] && [ "$HEADER_AT" -gt "$STREAM_AT" ]; then
		printf 'FAIL  %s  header@%s is inside a streamed segment (stream@%s)\n' "$LABEL" "$HEADER_AT" "$STREAM_AT"
		FAILED=$((FAILED + 1))
	elif [ -n "$H1_AT" ] && [ -n "$STREAM_AT" ] && [ "$H1_AT" -gt "$STREAM_AT" ]; then
		printf 'FAIL  %s  h1@%s is inside a streamed segment (stream@%s), not in <main>\n' "$LABEL" "$H1_AT" "$STREAM_AT"
		FAILED=$((FAILED + 1))
	elif [ -n "$H1_AT" ] && [ -n "$MAIN_END_AT" ] && [ "$H1_AT" -gt "$MAIN_END_AT" ]; then
		printf 'FAIL  %s  h1@%s comes after </main>@%s\n' "$LABEL" "$H1_AT" "$MAIN_END_AT"
		FAILED=$((FAILED + 1))
	elif [[ "$LABEL" == product/* ]] && [ "$SIZE" -gt "$MAX_PRODUCT_BYTES" ]; then
		printf 'FAIL  %s  %s bytes, over the %s a product page may send\n' "$LABEL" "$SIZE" "$MAX_PRODUCT_BYTES"
		FAILED=$((FAILED + 1))
	else
		printf 'ok    %s  header@%s h1@%s stream@%s\n' "$LABEL" "$HEADER_AT" "${H1_AT:-none}" "${STREAM_AT:-none}"
	fi
done

if [ "$FAILED" -eq 0 ]; then
	printf 'check-shell: %d document(s) ok\n' "$CHECKED"
	exit 0
fi

cat >&2 <<'MSG'

check-shell: the documents marked FAIL above are missing the chrome from their
prerendered shell, have their content outside <main>, or are too large. The usual causes:

  1. a <Suspense> around the children/chrome wrapper in app/layout.tsx — the
     boundary alone streams the chrome out of the shell, even when everything
     inside it is a cached read;
  2. a request-time read — cookies(), headers(), searchParams, params — awaited
     above the chrome; per-visitor data loads in the browser (see CartProvider);
  3. a client component in the chrome reading usePathname() or useSearchParams()
     without its own <Suspense> around it (see SearchInput); on a listing page,
     controls that read the URL belong inside the grid's boundary.
  4. (h1 failures) a <Suspense> around a page body or around cached data — React
     moves a resolved boundary into a hidden segment at the end of the HTML once
     the document passes 12,800 bytes. Render the body directly; a page that can
     be missing keeps only its 404 check in a boundary (NotFoundGuard).
  5. (size failures) data passed whole to a client component: hand it only the
     fields the browser reads (see browserVariants on the product page).

See AGENTS.md, "The prerendered shell". YNS_SHELL_CHECK=warn downgrades this to
a warning, YNS_SHELL_CHECK=off skips it.
MSG

if [ "$MODE" = "warn" ]; then
	exit 0
fi
exit 1
