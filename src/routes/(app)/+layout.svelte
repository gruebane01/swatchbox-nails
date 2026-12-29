<script lang="ts">
  import { setContext } from 'svelte';
  import { Dialog, Portal } from '@skeletonlabs/skeleton-svelte';
  import type { LayoutProps } from './$types';
  let { data, children }: LayoutProps = $props();
  let drawerOpen = $state(false);
  let adminPromptOpen = $state(false);
  let adminPromptError = $state('');
  let adminPromptSaving = $state(false);
  let theme = $state('light');
  setContext('openAdminPrompt', () => {
    adminPromptError = '';
    adminPromptOpen = true;
  });

  function toggleTheme() {
    theme = theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.mode = theme;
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
    document.documentElement.dataset.mode = theme;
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
        {#if data.user.adminMode}
          <form method="POST" action="/?/disableAdmin">
            <button type="submit" class="admin-badge on">Admin: ON</button>
          </form>
        {:else}
          <Dialog open={adminPromptOpen} onOpenChange={(details) => adminPromptOpen = details.open}>
            <Dialog.Trigger class="chip preset-tonal">Admin: OFF</Dialog.Trigger>
            <Portal>
              <Dialog.Backdrop class="dialog-backdrop" />
              <Dialog.Positioner class="dialog-positioner">
                <Dialog.Content class="card modal-box">
                  <Dialog.Title class="dialog-title">Enable Admin Mode</Dialog.Title>
                  <Dialog.Description>Re-enter your account password. Admin Mode applies only to this session.</Dialog.Description>
                  {#if adminPromptError}<p class="banner danger" role="alert">{adminPromptError}</p>{/if}
                  <form onsubmit={enableAdmin}>
                    <label>Password <input type="password" name="password" autocomplete="current-password" required /></label>
                    <div class="button-row">
                      <Dialog.CloseTrigger class="btn preset-tonal">Cancel</Dialog.CloseTrigger>
                      <button class="btnbtn preset-filled-primary-500" type="submit" disabled={adminPromptSaving}>{adminPromptSaving ? 'Checking…' : 'Enable'}</button>
                    </div>
                  </form>
                </Dialog.Content>
              </Dialog.Positioner>
            </Portal>
          </Dialog>
        {/if}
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
        <a href="/" onclick={() => drawerOpen = false}>Inventory</a>
        <a href="/?screen=form" onclick={() => drawerOpen = false}>+ Add Polish</a>
        <a href="/?screen=brands" onclick={() => drawerOpen = false}>Brands</a>
        <a href="/?screen=taxonomy" onclick={() => drawerOpen = false}>Tags &amp; Types</a>
        <hr />
        <a href="/?screen=admin" onclick={() => drawerOpen = false}>Admin &amp; Users</a>
        <a href="/?screen=logs" onclick={() => drawerOpen = false}>Operational Logs</a>
        <hr />
        <form method="POST" action="/login?/logout"><button class="btn preset-outlined-error-500" type="submit">Sign Out</button></form>
        <footer>Signed in as <strong>{data.user.username}</strong></footer>
      </nav>
    {/if}
    <main class="app-body">{@render children()}</main>
  </div>
</div>
