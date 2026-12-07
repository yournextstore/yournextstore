"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useEffect } from "react";

const LAST_RELOAD_KEY = "yns:stale-action-reload";
const RELOAD_COOLDOWN_MS = 60_000;

/**
 * A tab loaded before the latest deploy calls Server Actions the new build no longer has, and
 * Retry re-renders the same stale bundle. Only a full reload fetches the new one. The cooldown
 * keeps a deploy that is still rolling out from turning this into a reload loop.
 */
export function useReloadOnStaleAction(error: unknown) {
	useEffect(() => {
		if (!unstable_isUnrecognizedActionError(error)) {
			return;
		}
		const lastReload = Number(readSession(LAST_RELOAD_KEY) ?? 0);
		if (Date.now() - lastReload < RELOAD_COOLDOWN_MS) {
			return;
		}
		writeSession(LAST_RELOAD_KEY, String(Date.now()));
		window.location.reload();
	}, [error]);
}

// Storage throws when the browser blocks it (private modes, disabled cookies).
function readSession(key: string): string | null {
	try {
		return window.sessionStorage.getItem(key);
	} catch {
		return null;
	}
}

function writeSession(key: string, value: string) {
	try {
		window.sessionStorage.setItem(key, value);
	} catch {}
}
