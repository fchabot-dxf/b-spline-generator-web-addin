// The add-in's 'build_info' push {sha, version, built_at, dirty, status, message} -> the Settings > Version badge.
// H23 item 93: a stale/dirty deploy used to go to the fixed status line (#fusion-status), which sits OVER the header
// buttons and, as a 'warn', never clears -- a worktree deploy covered them for the whole session ("could not resolve
// source HEAD"). The warning now marks the header's Settings button instead (where the badge lives); 'unknown' (can't
// tell, not a warning) only mutes the badge. Nothing here touches the status line.

export function paintBuildInfo(info) {
    const badge = document.getElementById('build-badge');
    const settings = document.getElementById('settings-btn');
    const status = info.status || 'unknown';
    const sha = info.sha || 'unknown';
    if (settings) {
        settings.classList.toggle('build-warn', status === 'stale');
        if (status === 'stale') settings.title = `Settings -- ${info.message || 'Deployed add-in is stale'}`;
        else settings.title = 'Settings';
    }
    if (!badge) return;
    badge.title = info.message || '';
    if (status === 'unknown' || sha === 'unknown') {
        badge.className = 'cad-nav-version build-unknown';
        return;
    }
    // Fred (2026-10-03): the date-based version (YYYY.MM.DD-N) leads; older
    // deploys without one fall back to the build date.
    const label = info.version || String(info.built_at || '').slice(0, 10);
    const glyph = status === 'ok' ? '✓' : '⚠';
    const edits = info.dirty ? ' +edits' : '';
    badge.textContent = `${glyph} ${label} · ${sha}${edits}`;
    badge.className = `cad-nav-version build-${status}`;
    badge.dataset.build = 'fusion';
}

// The website build: the merge gate writes html/version.json ({version, sha, built_at}) into every pushed main commit.
// Inside Fusion the add-in's build_info push is the truth for the badge (data-build="fusion"), so the web version never
// overwrites a known build; the splash may show the web version anywhere. Missing file / network error / bad JSON =
// the fallback text stays, silently.
export function paintSiteVersion(info) {
    const version = String((info && info.version) || '').trim();
    if (!version) return;
    const sha = String(info.sha || '').trim();
    const splash = document.getElementById('app-splash-version');
    if (splash) splash.textContent = version === 'dev' ? 'dev' : `v${version}`;
    const badge = document.getElementById('build-badge');
    if (!badge || badge.dataset.build === 'fusion') return;
    badge.textContent = version === 'dev' || !sha ? version : `${version} \u00b7 ${sha}`;
    badge.title = String(info.built_at || '');
    badge.dataset.build = 'web';
}

export async function loadSiteVersion(fetchFn = (typeof fetch === 'function' ? fetch : null)) {
    try {
        if (!fetchFn) return;
        const res = await fetchFn('version.json', { cache: 'no-store' });
        if (!res || !res.ok) return;
        paintSiteVersion(await res.json());
    } catch (e) {
        console.debug('[build-badge] no version.json, keeping the fallback label');
    }
}
