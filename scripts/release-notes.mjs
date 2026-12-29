#!/usr/bin/env node
/**
 * Nota de publicación a producción (docs/operacion/CICLO_DE_CAMBIOS_Y_PUBLICACIONES.md).
 *
 * Cada merge a `main` publica producción (Cloudflare Workers Builds). El flujo `.github/workflows/nota-de-publicacion.yml`
 * corre este script y crea una Release de GitHub con la lista, en español, de los PR que entraron desde la Release
 * anterior; GitHub le manda un correo a quien mira «Releases» del repo. Un correo por publicación, no uno por
 * comentario.
 *
 * Solo lee git: los títulos salen del mensaje de cada merge («Merge pull request #N from org/rama» + el título del
 * PR en la línea siguiente), sin llamar a ninguna API.
 *
 *   node scripts/release-notes.mjs [--to <ref>] [--from <ref>] [--out <archivo.json>] [--wait-deploy]
 *
 * Sin --from usa la última etiqueta `produccion/*` contenida en --to; si no hay, solo el último merge.
 *
 * Con --wait-deploy (lo usa el flujo en cada push a main) espera a que el check de Cloudflare de ese commit termine:
 * la nota sale solo si la publicación salió bien, con la hora en que quedó viva. Si falló, o no aparece, termina con
 * error y no hay Release: anunciar algo que no está en producción mentiría, y su etiqueta haría que la nota
 * siguiente omitiera esos cambios.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIELD = "\x1f";
const RECORD = "\x1e";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTHS_LONG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** Las publicaciones se fechan en la hora del negocio. */
const TIME_ZONE = "America/Guayaquil";
/** Ramas de entorno: un PR entre ellas solo mueve lo que ya se listó por su cuenta. */
const ENVIRONMENT_BRANCHES = new Set(["main", "staging"]);
const GROUPS = [
    { key: "feat", title: "Nuevo" },
    { key: "fix", title: "Arreglos" },
    { key: "other", title: "Mantenimiento" },
];
/** El check que Cloudflare Workers Builds deja en cada commit de main: es la publicación de la app. */
export const PRODUCTION_DEPLOY_CHECK = "Workers Builds: simplia-leads-saas";
const DEPLOY_POLL_MS = 20_000;
const DEPLOY_WAIT_MS = 30 * 60_000;
/** Sin el check después de esto, Cloudflare no está publicando este commit. */
const DEPLOY_MISSING_MS = 10 * 60_000;

/**
 * Estado de la publicación según los check-runs del commit (`GET /commits/{sha}/check-runs`). Si Cloudflare reintentó,
 * manda el más reciente.
 */
export const productionDeployState = (checkRuns, name = PRODUCTION_DEPLOY_CHECK) => {
    const runs = (Array.isArray(checkRuns) ? checkRuns : []).filter((run) => run?.name === name);
    if (runs.length === 0) return { state: "missing", completedAt: null };
    const latest = runs.reduce((a, b) => (String(b.started_at ?? "") > String(a.started_at ?? "") ? b : a));
    if (latest.status !== "completed") return { state: "pending", completedAt: null };
    return latest.conclusion === "success"
        ? { state: "success", completedAt: latest.completed_at ?? null }
        : { state: "failure", completedAt: latest.completed_at ?? null, conclusion: latest.conclusion ?? null };
};

/** `git log --merges --format=%s<US>%b<RS>` → PR con número, rama y título. */
export const parseMergedPullRequests = (log) =>
    String(log ?? "")
        .split(RECORD)
        .map((record) => record.replace(/^\s+/, ""))
        .filter(Boolean)
        .map((record) => {
            const [subject = "", body = ""] = record.split(FIELD);
            const match = subject.trim().match(/^Merge pull request #(\d+) from [^/\s]+\/(\S+)$/);
            if (!match) return null;
            const title = body.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
            return { number: Number(match[1]), branch: match[2], title };
        })
        .filter(Boolean);

const capitalize = (text) => (text ? text.charAt(0).toLocaleUpperCase("es") + text.slice(1) : text);

/** Siglas y nombres propios del repo que no se capitalizan como palabra. */
const SCOPE_NAMES = { n8n: "n8n", sql: "SQL", rls: "RLS", api: "API", ci: "CI", ui: "UI", capi: "CAPI", bre: "BRE" };
const scopeLabel = (scope) => scope.split(/[-_]/).map((word, index) => SCOPE_NAMES[word.toLowerCase()] ?? (index === 0 ? capitalize(word) : word)).join(" ");

/** «feat(equipo): todo con el nombre del grupo» → grupo «feat» y «Equipo: todo con el nombre del grupo». */
export const describePullRequest = (title) => {
    const raw = String(title ?? "").trim();
    const match = raw.match(/^(\w+)(?:\(([^)]+)\))?!?:\s*(.+)$/);
    if (!match) return { group: "other", text: capitalize(raw) };
    const [, type, scope, rest] = match;
    const group = type === "feat" ? "feat" : type === "fix" ? "fix" : "other";
    const text = scope ? `${scopeLabel(scope)}: ${rest}` : capitalize(rest);
    return { group, text };
};

const zonedParts = (date) => {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat("en-US", {
            timeZone: TIME_ZONE,
            year: "numeric",
            month: "numeric",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
        }).formatToParts(date).map((part) => [part.type, part.value]),
    );
    return { year: parts.year, month: Number(parts.month), day: Number(parts.day), hour: parts.hour, minute: parts.minute };
};

/** Título, etiqueta y texto de la Release. Puro: la fecha y los PR entran como datos. */
export const buildReleaseNote = ({ pullRequests, commit, date, previousTag = null, repositoryUrl = null }) => {
    const { year, month, day, hour, minute } = zonedParts(date);
    const shortCommit = String(commit).slice(0, 7);
    const included = pullRequests.filter((pr) => !ENVIRONMENT_BRANCHES.has(pr.branch));
    const unique = [...new Map(included.map((pr) => [pr.number, pr])).values()].sort((a, b) => a.number - b.number);

    const lines = [
        `Se publicó en producción el ${day} de ${MONTHS_LONG[month - 1]} de ${year} a las ${hour}:${minute} (hora de Ecuador).`,
        "",
    ];
    if (unique.length === 0) {
        lines.push("Esta publicación no trae cambios nuevos registrados en un PR.", "");
    }
    for (const group of GROUPS) {
        const items = unique.map((pr) => ({ ...describePullRequest(pr.title), number: pr.number })).filter((pr) => pr.group === group.key);
        if (items.length === 0) continue;
        lines.push(`### ${group.title}`, "", ...items.map((item) => `- ${item.text} (#${item.number})`), "");
    }
    const compare = repositoryUrl && previousTag ? ` · [Todos los cambios](${repositoryUrl}/compare/${encodeURIComponent(previousTag)}...${shortCommit})` : "";
    lines.push(`Versión \`${shortCommit}\`${compare}`);

    const pad = (value) => String(value).padStart(2, "0");
    return {
        tag: `produccion/${year}-${pad(month)}-${pad(day)}-${pad(hour)}${pad(minute)}-${shortCommit}`,
        title: `Producción · ${day} ${MONTHS[month - 1]} ${year}, ${hour}:${minute}`,
        body: `${lines.join("\n")}\n`,
        pullRequests: unique.map((pr) => pr.number),
    };
};

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();

const readFlag = (argv, name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitForProductionDeploy = async (commit) => {
    const api = process.env.GITHUB_API_URL ?? "https://api.github.com";
    const repository = process.env.GITHUB_REPOSITORY;
    const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
    if (!repository || !token) throw new Error("--wait-deploy necesita GITHUB_REPOSITORY y GH_TOKEN.");
    const started = Date.now();
    for (;;) {
        const response = await fetch(`${api}/repos/${repository}/commits/${commit}/check-runs?per_page=100`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
        });
        const status = response.ok ? productionDeployState((await response.json()).check_runs) : { state: "pending" };
        const waited = Date.now() - started;
        if (status.state === "success") return status;
        if (status.state === "failure") throw new Error(`Cloudflare no publicó ${commit.slice(0, 7)} (${status.conclusion}). No se crea la nota.`);
        if (status.state === "missing" && waited > DEPLOY_MISSING_MS) {
            throw new Error(`No aparece «${PRODUCTION_DEPLOY_CHECK}» en ${commit.slice(0, 7)}: Cloudflare no está publicando main.`);
        }
        if (waited > DEPLOY_WAIT_MS) throw new Error(`Cloudflare no terminó de publicar ${commit.slice(0, 7)} en 30 min.`);
        await sleep(DEPLOY_POLL_MS);
    }
};

const main = async (argv) => {
    const to = readFlag(argv, "--to") ?? "HEAD";
    const commit = git("rev-parse", to);
    const deploy = argv.includes("--wait-deploy") ? await waitForProductionDeploy(commit) : null;
    const previousTag = readFlag(argv, "--from")
        ?? git("tag", "--list", "produccion/*", "--merged", commit, "--sort=-creatordate").split("\n").filter(Boolean)[0]
        ?? null;
    const from = previousTag ?? `${commit}^1`;
    const log = git("log", "--merges", `--format=%s${FIELD}%b${RECORD}`, `${from}..${commit}`);
    const server = process.env.GITHUB_SERVER_URL;
    const repository = process.env.GITHUB_REPOSITORY;
    const note = buildReleaseNote({
        pullRequests: parseMergedPullRequests(log),
        commit,
        date: deploy?.completedAt ? new Date(deploy.completedAt) : new Date(),
        previousTag,
        repositoryUrl: server && repository ? `${server}/${repository}` : null,
    });
    const out = readFlag(argv, "--out");
    if (out) writeFileSync(out, JSON.stringify(note, null, 2));
    process.stdout.write(`${note.title}\n${note.tag}\n\n${note.body}`);
};

const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
if (process.argv[1] && samePath(fileURLToPath(import.meta.url), process.argv[1])) {
    main(process.argv.slice(2)).catch((error) => {
        process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
        process.exit(1);
    });
}
