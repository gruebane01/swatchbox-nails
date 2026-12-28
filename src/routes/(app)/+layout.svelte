<script lang="ts">
  import type { LayoutProps } from './$types';
  let { data, children }: LayoutProps = $props();
  let drawerOpen = $state(false);
  let adminPromptOpen = $state(false);
  let adminPromptError = $state('');
  let adminPromptSaving = $state(false);
  let theme = $state('light');

  function toggleTheme() {
    theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('swatchbox-theme', theme);
  }
  async function enableAdmin(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    adminPromptSaving = true;
    adminPromptError = '';
    try {
      const response = await fetch('/?/enableAdmin', {
        method: 'POST',
        headers: { accept: 'application/json', 'x-sveltekit-action': 'true' },
        body: new FormData(form)
      });
      if (!response.ok) {
        adminPromptError = 'Password check failed. Admin Mode remains off.';
        return;
      }
      adminPromptOpen = false;
      window.location.reload();
    } catch {
      adminPromptError = 'Could not verify the password. Admin Mode remains off.';
    } finally {
      adminPromptSaving = false;
    }
  }

  $effect(() => {
    const saved = localStorage.getItem('swatchbox-theme');
    theme = saved === 'light' || saved === 'dark'
      ? saved
      : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
  });
</script>

<svelte:head><title>Swatchbox</title></svelte:head>
<svelte:window onkeydown={(event) => {
  if (event.key === 'Escape') {
    drawerOpen = false;
    adminPromptOpen = false;
  }
}} />

<div class="app-frame">
  <header class="app-header">
    <div class="header-left">
      <button class="icon-button" aria-label="Open Navigation Menu" aria-expanded={drawerOpen} onclick={() => drawerOpen = !drawerOpen}>☰</button>
      <a class="brand-mark" href="/">◈ <strong>Swatchbox</strong></a>
    </div>
    <div class="header-right">
      <button class="quiet" type="button" aria-label="Toggle light or dark theme" onclick={toggleTheme}>{theme === 'dark' ? '☼ Light' : '☾ Dark'}</button>
      <span class="user-pill">{data.user.username}</span>
      {#if data.user.role === 'admin'}
        <form method="POST" action="/?/disableAdmin">
          {#if data.user.adminMode}
            <button type="submit" class="admin-badge on">Admin: ON</button>
          {:else}
            <button type="button" class="admin-badge" onclick={() => { adminPromptError = ''; adminPromptOpen = true; }}>Admin: OFF</button>
          {/if}
        </form>
      {/if}
    </div>
  </header>
  {#if data.user.adminMode}
    <div class="admin-banner"><strong>ADMIN MODE ON</strong> — Account actions unlocked for this session. <form method="POST" action="/?/disableAdmin"><button class="quiet" type="submit">Turn Off</button></form></div>
  {/if}
  <div class="shell">
    {#if drawerOpen}
      <button class="drawer-backdrop" aria-label="Close navigation" onclick={() => drawerOpen = false}></button>
      <nav class="drawer" aria-label="Main Navigation" aria-hidden={!drawerOpen}>
        <button class="drawer-close" aria-label="Close Menu" onclick={() => drawerOpen = false}>×</button>
        <a href="/">Inventory</a>
        <a href="/?screen=form">+ Add Polish</a>
        <a href="/?screen=brands">Brands</a>
        <a href="/?screen=taxonomy">Tags &amp; Types</a>
        <hr />
        <a href="/?screen=admin">Admin &amp; Users</a>
        <a href="/?screen=logs">Operational Logs</a>
        <hr />
        <form method="POST" action="/login?/logout"><button class="sign-out" type="submit">Sign Out</button></form>
        <footer>Signed in as <strong>{data.user.username}</strong></footer>
      </nav>
    {/if}
    <main class="app-body">{@render children()}</main>
  </div>
  {#if adminPromptOpen}
    <div class="modal-backdrop">
      <dialog open class="modal-box" aria-labelledby="admin-title">
        <h2 id="admin-title">Enable Admin Mode</h2>
        <p>Re-enter your account password. Admin Mode applies only to this session.</p>
        {#if adminPromptError}<p class="banner danger" role="alert">{adminPromptError}</p>{/if}
        <form onsubmit={enableAdmin}>
          <label>Password <input type="password" name="password" autocomplete="current-password" required /></label>
          <div class="button-row">
            <button type="button" class="button" onclick={() => adminPromptOpen = false}>Cancel</button>
            <button class="button primary" type="submit" disabled={adminPromptSaving}>{adminPromptSaving ? 'Checking…' : 'Enable'}</button>
          </div>
        </form>
      </dialog>
    </div>
  {/if}
</div>
