#!/usr/bin/env bun
// Brings a store checkout's platform-managed files to this repo's `origin/main`.
//
//   bun update-managed-files.ts <store dir>                      update both files, or stop when one holds store code
//   bun update-managed-files.ts <store dir> --replace-own-code   update them even so, after the code was moved
//
// Prints `current`, `updated <files>` or `own-code` with the lines. Exit code 3 for `own-code`: nothing was written.
//
// Store code is a line no version of the file on `main` ever had, like a migrated shop's redirects. A copy that only
// mixes versions of the template holds nothing of the store's own.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MANAGED = ["proxy.ts", "instrumentation-client.ts"];
const [storeDir] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (!storeDir) throw new Error("Pass the store's checkout folder.");

const git = (...args: string[]) => {
	const result = Bun.spawnSync(["git", "-C", import.meta.dir, ...args]);
	if (!result.success) throw new Error(`git ${args.join(" ")}: ${result.stderr.toString().trim()}`);
	return result.stdout.toString();
};

const codeLines = (text: string) =>
	text
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line !== "" && !/^(\/\/|\/?\*)/.test(line));

const platformLines = (path: string) =>
	new Set(
		git("log", "--format=%H", "--diff-filter=d", "origin/main", "--", `:/${path}`)
			.split("\n")
			.filter(Boolean)
			.flatMap((commit) => codeLines(git("show", `${commit}:${path}`))),
	);

const files = MANAGED.map((path) => {
	const file = join(storeDir, path);
	return {
		path,
		file,
		store: existsSync(file) ? readFileSync(file, "utf8") : null,
		template: git("show", `origin/main:${path}`),
	};
}).filter(({ store, template }) => store !== template);

const ownCode = files.flatMap(({ path, store }) => {
	const platform = platformLines(path);
	const lines = codeLines(store ?? "").filter((line) => !platform.has(line));
	return lines.length > 0 ? [{ path, lines }] : [];
});

if (files.length === 0) {
	console.log("current");
} else if (ownCode.length > 0 && !process.argv.includes("--replace-own-code")) {
	console.log("own-code");
	for (const { path, lines } of ownCode) {
		console.log(`${path}: ${lines.length} lines of the store's own`);
		for (const line of lines.slice(0, 20)) console.log(`  ${line.slice(0, 160)}`);
	}
	process.exitCode = 3;
} else {
	for (const { file, template } of files) writeFileSync(file, template);
	console.log(`updated ${files.map(({ path }) => path).join(" ")}`);
}
