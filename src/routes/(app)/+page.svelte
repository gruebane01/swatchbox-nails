<script lang="ts">
  import TagPicker from '$lib/components/TagPicker.svelte';
  import type { PageProps } from './$types';
  let { data, form }: PageProps = $props();
  const selected = $derived(data.inventory.find((polish) => Number(polish.id) === data.selected));
  const cats = ['color', 'finish', 'effect'] as const;
  const steps = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  let formName = $state('');
  let formBrandId = $state('');
  const editingPolish = $derived(data.screen === 'form'
    ? data.inventory.find((polish) => Number(polish.id) === data.selected)
    : undefined);
  const possibleDuplicate = $derived(Boolean(formName.trim()) && data.inventory.some((polish) =>
    Number(polish.id) !== Number(editingPolish?.id ?? 0)
    && Number(polish.brandId) === Number(formBrandId)
    && String(polish.name).toLocaleLowerCase() === formName.trim().toLocaleLowerCase()
  ));
  const selectedCover = $derived(selected?.photos.find((photo) => photo.cover) ?? selected?.photos[0]);
  function starFill(value: number | null, star: number): number {
    const rating = Number(value ?? 0);
    return Math.max(0, Math.min(1, rating - star + 1));
  }
  function isLastActiveAdmin(account: { role: string; active: boolean }): boolean {
    return account.role === 'admin' && account.active
      && data.accounts.filter((candidate) => candidate.role === 'admin' && candidate.active).length <= 1;
  }
  const filterMenus = $derived([
    { category: 'brand', label: 'Brand', items: data.taxonomy.brands.map((item) => item.name), selected: data.filters.brands },
    { category: 'type', label: 'Type', items: data.taxonomy.types.map((item) => item.name), selected: data.filters.types },
    { category: 'color', label: 'Color', items: data.taxonomy.tags.filter((tag) => tag.category === 'color').map((item) => item.name), selected: data.filters.colors },
    { category: 'finish', label: 'Finish', items: data.taxonomy.tags.filter((tag) => tag.category === 'finish').map((item) => item.name), selected: data.filters.finishes },
    { category: 'effect', label: 'Effect', items: data.taxonomy.tags.filter((tag) => tag.category === 'effect').map((item) => item.name), selected: data.filters.effects }
  ]);
  $effect(() => {
    if (data.screen === 'form') {
      formName = String(editingPolish?.name ?? '');
      formBrandId = String(editingPolish?.brandId ?? data.taxonomy.brands[0]?.id ?? '');
    }
  });
</script>

<svelte:head>
  <title>{data.screen === 'inventory' ? 'Shared Inventory' : data.screen} · Swatchbox</title>
</svelte:head>

{#if form?.message}<p class="banner danger" role="alert">{form.message}</p>{/if}

{#if data.screen === 'inventory'}
  <section class="page-heading">
    <div><h1>Shared Inventory</h1><p class="muted">{data.inventory.length} polishes · Showing {data.user.username}’s rating</p></div>
    <a class="button primary" href="/?screen=form">+ Add Polish</a>
  </section>
  <form class="filter-bar" method="GET">
    <input type="hidden" name="screen" value="inventory" />
    <input class="search" type="search" name="q" value={data.filters.search} placeholder="Search name, brand, notes, #ID, collection ID" aria-label="Search inventory" />
    {#each filterMenus as filter}
      <details class="filter-menu">
        <summary>{filter.label}{filter.selected.length ? ` · ${filter.selected.length}` : ''}</summary>
        <div class="filter-options">
          {#each filter.items as value}
            <label><input type="checkbox" name={filter.category} value={value} checked={filter.selected.includes(value)} /> {value}</label>
          {/each}
          <button class="quiet" type="button" onclick={(event) => {
            const details = (event.currentTarget as HTMLElement).closest('details');
            details?.querySelectorAll('input[type=checkbox]').forEach((input) => (input as HTMLInputElement).checked = false);
          }}>Clear choices</button>
        </div>
      </details>
    {/each}
    <select name="sort" aria-label="Sort inventory">
      <option value="name" selected={data.filters.sort === 'name'}>Name A–Z</option>
      <option value="brand" selected={data.filters.sort === 'brand'}>Brand A–Z</option>
      <option value="date" selected={data.filters.sort === 'date'}>Date Added (Newest)</option>
      <option value="myrating_desc" selected={data.filters.sort === 'myrating_desc'}>My Rating (High → Low)</option>
      <option value="myrating_asc" selected={data.filters.sort === 'myrating_asc'}>My Rating (Low → High)</option>
    </select>
    <button class="button" type="submit">Apply</button>
    <a class="button" href="/">Reset</a>
  </form>

  {#if data.inventory.length}
    <div class="tile-grid">
      {#each data.inventory as polish}
        <article class="polish-tile">
          <a class="swatch-box" href={`/?screen=detail&id=${polish.id}`} aria-label={`View ${polish.name}`}>
            {#if polish.photos[0]}<img src={polish.photos.find((photo) => photo.cover)?.url ?? polish.photos[0].url} alt={`${polish.name} swatch`} />{:else}<span>No Photo</span>{/if}
            {#if polish.photos.length}<span class="photo-count">{polish.photos.length}</span>{/if}
          </a>
          <div class="tile-body">
            <a class="tile-title" title={polish.name} href={`/?screen=detail&id=${polish.id}`}>{polish.name}</a>
            <div class="tile-brand">{polish.brand}</div>
            <div class="tile-meta"><span class="badge">{polish.type}</span><span class="badge mono">#{polish.id}</span>{#if polish.collectionId}<span class="badge mono">{polish.collectionId}</span>{/if}</div>
            <form method="POST" action="/?/saveRating" class="rating-control">
              <input type="hidden" name="polishId" value={polish.id} />
              <span class="star-list" aria-label={polish.myRating ? `Your rating ${Number(polish.myRating).toFixed(1)} out of 5` : 'Not rated'}>
                {#each [1, 2, 3, 4, 5] as star}
                  <span class="star-unit">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <defs><linearGradient id={`star-${polish.id}-${star}`}><stop offset={`${starFill(polish.myRating, star) * 100}%`} stop-color="#d97706" /><stop offset={`${starFill(polish.myRating, star) * 100}%`} stop-color="var(--bg-subtle)" /></linearGradient></defs>
                      <path d="M12 2.2l2.92 5.91 6.53.95-4.72 4.6 1.11 6.5L12 17.09l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.2z" fill={`url(#star-${polish.id}-${star})`} />
                    </svg>
                    <button class="star-hit left" type="submit" name="value" value={star - 0.5} aria-label={`Rate ${star - 0.5} stars`}></button>
                    <button class="star-hit right" type="submit" name="value" value={star} aria-label={`Rate ${star} stars`}></button>
                  </span>
                {/each}
              </span><span class="mono">{Number(polish.myRating ?? 0) ? Number(polish.myRating).toFixed(1) : '—'}</span>
            </form>
          </div>
        </article>
      {/each}
    </div>
  {:else}
    <div class="panel empty"><strong>No matching polishes.</strong><p>Try changing your search or filters.</p><a class="button" href="/">Reset filters</a></div>
  {/if}

{:else if data.screen === 'form'}
  <section class="form-page">
    <h1>{editingPolish ? `Edit Polish #${editingPolish.id}` : 'Add Polish'}</h1>
    {#if possibleDuplicate}<p class="banner warning"><strong>Possible duplicate</strong> — a polish with this brand and name already exists. You may still save.</p>{/if}
    <form method="POST" action="/?/savePolish" class="panel form-stack">
      {#if editingPolish}<input type="hidden" name="id" value={editingPolish.id} />{/if}
      <div class="form-grid">
        <label>Brand * <select required name="brandId" bind:value={formBrandId}>
          {#each data.taxonomy.brands as brand}<option value={brand.id}>{brand.name}</option>{/each}
        </select></label>
        <label>Product Type * <select required name="typeId" value={editingPolish?.typeId ?? data.taxonomy.types[0]?.id ?? ''}>
          {#each data.taxonomy.types as type}<option value={type.id}>{type.name}</option>{/each}
        </select></label>
        <label>Polish Name * <input required name="name" bind:value={formName} maxlength="200" /></label>
        <label>Collection ID <input name="collectionId" value={editingPolish?.collectionId ?? ''} maxlength="100" /></label>
      </div>
      {#each cats as category}
        <fieldset><legend>{category[0].toUpperCase() + category.slice(1)} tags</legend>
          <TagPicker
            {category}
            options={data.taxonomy.tags.filter((tag) => tag.category === category).map((tag) => tag.name)}
            selected={editingPolish?.tags[category] ?? []}
          />
        </fieldset>
      {/each}
      <label>Shared Notes <textarea name="notes" rows="4">{editingPolish?.notes ?? ''}</textarea></label>
      <div class="button-row"><a class="button" href={editingPolish ? `/?screen=detail&id=${editingPolish.id}` : '/'}>Cancel</a><button class="button primary" type="submit">{editingPolish ? 'Save Changes' : 'Save Polish'}</button></div>
    </form>
  </section>

{:else if data.screen === 'detail' && selected}
  <a class="button back" href="/">← Back to Inventory</a>
  <section class="detail-grid">
    <div class="panel">
      <h2>Photos ({selected.photos.length})</h2>
      {#if selected.photos.length}
        {#if selectedCover}<img class="detail-photo" src={selectedCover.url} alt={selectedCover.label || selected.name} />{/if}
        <div class="photo-strip">{#each selected.photos as photo}
          <div class="photo-thumbnail"><img src={photo.url} alt={photo.label || 'Polish photo'} />{#if photo.cover}<span>Cover</span>{/if}
            <div class="button-row">
              {#if !photo.cover}<form method="POST" action="/?/setCover"><input type="hidden" name="photoId" value={photo.id} /><button class="button small" type="submit">Set cover</button></form>{/if}
              <form method="POST" action="/?/removePhoto" onsubmit={(event) => !confirm('Remove this photo?') && event.preventDefault()}><input type="hidden" name="photoId" value={photo.id} /><button class="button small danger-button" type="submit">Remove</button></form>
            </div>
          </div>
        {/each}</div>
      {:else}<div class="photo-empty">No photos yet</div>{/if}
      <form method="POST" action="/?/uploadPhoto" enctype="multipart/form-data" class="upload-form">
        <input type="hidden" name="polishId" value={selected.id} />
        <label>Add Photo <input type="file" name="image" accept="image/*,.heic,.heif" required /></label>
        <p class="fineprint">Maximum 25 MB. Images are resized to 2,048 px and stripped of metadata; the original is not retained.</p>
        <button class="button primary" type="submit">Upload Photo</button>
      </form>
    </div>
    <div class="panel">
      <div class="detail-top">
        <div><div class="tile-meta"><span class="badge mono">#{selected.id}</span>{#if selected.collectionId}<span class="badge mono">{selected.collectionId}</span>{/if}<span class="badge">{selected.type}</span></div>
          <h1>{selected.name}</h1><p class="tile-brand">{selected.brand}</p></div>
        <div class="button-row"><a class="button small" href={`/?screen=form&id=${selected.id}`}>Edit</a>
          <form method="POST" action="/?/deletePolish" onsubmit={(event) => !confirm(`Permanently delete #${selected.id} ${selected.name}? This removes its photos and ratings; the ID is not reused.`) && event.preventDefault()}>
            <input type="hidden" name="id" value={selected.id} /><button class="button small danger-button" type="submit">Delete</button>
          </form>
        </div>
      </div>
      {#each cats as category}<p><strong>{category[0].toUpperCase() + category.slice(1)}:</strong> {selected.tags[category].length ? selected.tags[category].join(', ') : '—'}</p>{/each}
      <h2>Shared Notes</h2><p>{selected.notes || 'No shared notes.'}</p>
      <hr />
      <h2>Attributed Ratings</h2>
      {#each selected.ratings as rating}
        <div class="rating-row"><span><strong>{rating.username}</strong> {rating.active ? '(read-only)' : '(inactive)'}</span><span class="stars-readonly">{'★'.repeat(Math.floor(rating.value))}{rating.value % 1 ? '½' : ''} <span class="mono">{rating.value.toFixed(1)}</span></span>
          {#if !rating.active && data.user.adminMode}
            <form method="POST" action="/?/deleteFormerRating" onsubmit={(event) => !confirm(`Delete ${rating.username}'s rating?`) && event.preventDefault()}><input type="hidden" name="polishId" value={selected.id} /><input type="hidden" name="userId" value={rating.userId} /><button class="button small danger-button" type="submit">Delete Rating</button></form>
          {/if}
        </div>
      {/each}
      <form method="POST" action="/?/saveRating" class="rating-edit"><input type="hidden" name="polishId" value={selected.id} />
        <label>Your rating <select name="value" value={selected.myRating ?? ''}><option value="">Not rated</option>{#each steps as step}<option value={step}>{step.toFixed(1)} stars</option>{/each}</select></label>
        <button class="button primary" type="submit">Save Rating</button>
      </form>
      <form method="POST" action="/?/clearRating" class="inline-form"><input type="hidden" name="polishId" value={selected.id} /><button class="button small" type="submit">Clear rating</button></form>
      <section class="personal-note"><h2>Personal Note <span class="muted">(Only visible to {data.user.username})</span></h2>
        <form method="POST" action="/?/savePersonalNote"><input type="hidden" name="polishId" value={selected.id} />
          <textarea name="note" rows="4" placeholder="Private note only you can see">{selected.personalNote}</textarea><button class="button primary" type="submit">Save Note</button>
        </form>
      </section>
    </div>
  </section>

{:else if data.screen === 'brands'}
  <section class="page-heading"><div><h1>Brands</h1><p class="muted">Names are unique regardless of capitalization.</p></div></section>
  <form class="panel inline-form" method="POST" action="/?/addBrand"><input name="name" placeholder="Brand name" aria-label="Brand name" required /><input type="url" name="website" placeholder="Website (optional)" aria-label="Website" /><button class="button primary" type="submit">Add Brand</button></form>
  <div class="table-wrap"><table><thead><tr><th>Brand</th><th>Website</th><th>Polishes</th><th>Actions</th></tr></thead><tbody>
    {#each data.taxonomy.brands as brand}
      <tr><td><form method="POST" action="/?/updateBrand" class="inline-form"><input type="hidden" name="id" value={brand.id} /><input name="name" value={brand.name} required /><input type="url" name="website" value={brand.website} placeholder="Website" /><button class="button small" type="submit">Save</button></form></td><td>{#if brand.website}<a href={brand.website} target="_blank" rel="noopener noreferrer">{brand.website}</a>{:else}—{/if}</td><td>{brand.polishCount}</td><td><form method="POST" action="/?/deleteBrand" onsubmit={(event) => !confirm(`Delete ${brand.name}?`) && event.preventDefault()}><input type="hidden" name="id" value={brand.id} /><button class="button small danger-button" disabled={brand.polishCount > 0}>Delete</button></form></td></tr>
    {/each}
  </tbody></table></div>

{:else if data.screen === 'taxonomy'}
  <h1>Tags &amp; Types</h1>
  <section class="panel"><h2>Product Types</h2><form method="POST" action="/?/addType" class="inline-form"><input name="name" placeholder="New product type" required /><button class="button primary" type="submit">Add Type</button></form>
    <div class="table-wrap"><table><thead><tr><th>Type</th><th>In Use</th><th>Action</th></tr></thead><tbody>{#each data.taxonomy.types as type}
      <tr><td><form method="POST" action="/?/updateType" class="inline-form"><input type="hidden" name="id" value={type.id} /><input name="name" value={type.name} required /><button class="button small" type="submit">Rename</button></form></td><td>{type.polishCount}</td><td><form method="POST" action="/?/deleteType"><input type="hidden" name="id" value={type.id} /><button class="button small danger-button" disabled={type.polishCount > 0}>Delete</button></form></td></tr>
    {/each}</tbody></table></div>
  </section>
  <div class="taxonomy-grid">{#each cats as category}
    <section class="panel"><h2>{category[0].toUpperCase() + category.slice(1)}</h2><form method="POST" action="/?/addTag" class="inline-form"><input type="hidden" name="category" value={category} /><input name="name" placeholder={`New ${category}`} required /><button class="button primary" type="submit">Add</button></form>
      <div class="tag-cloud">{#each data.taxonomy.tags.filter((tag) => tag.category === category) as tag}
        <span class="tag-chip"><form method="POST" action="/?/renameTag" class="inline-form"><input type="hidden" name="id" value={tag.id} /><input name="name" value={tag.name} aria-label={`Rename ${tag.name}`} /><button class="button small" type="submit">Save</button></form>
          <form method="POST" action="/?/deleteTag" onsubmit={(event) => !confirm(`Remove ${tag.name} from all polishes?`) && event.preventDefault()}><input type="hidden" name="id" value={tag.id} /><button class="icon-danger" aria-label={`Delete ${tag.name}`} type="submit">×</button></form>
        </span>
      {/each}</div>
    </section>
  {/each}</div>

{:else if data.screen === 'admin'}
  <h1>Admin &amp; Users</h1>
  {#if !data.user.adminMode}<p class="banner warning">Admin Mode is off. Enable it from the header to use account actions.</p>{:else}<p class="banner success">Admin Mode is on for this session.</p>{/if}
  <section class="panel"><h2>Household Accounts</h2>
    {#if data.user.adminMode}<form method="POST" action="/?/createAccount" class="inline-form"><input name="username" placeholder="Username" required /><input type="password" name="password" placeholder="Initial password (12+ characters)" minlength="12" required /><select name="role"><option value="member">Member</option><option value="admin">Administrator</option></select><button class="button primary" type="submit">Create Account</button></form>{/if}
    <div class="table-wrap"><table><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Reset password</th><th>Deactivate</th></tr></thead><tbody>
      {#each data.accounts as account}
        <tr><td>{account.username}</td><td>{account.role}</td><td>{account.active ? 'Active' : 'Inactive'}</td>
          <td><form method="POST" action="/?/resetPassword" class="inline-form"><input type="hidden" name="userId" value={account.id} /><input type="password" name="password" placeholder="New password (12+)" minlength="12" required disabled={!data.user.adminMode} /><button class="button small" type="submit" disabled={!data.user.adminMode}>Reset</button></form></td>
          <td><form method="POST" action="/?/deactivateAccount" onsubmit={(event) => !confirm(`Deactivate ${account.username}? Ratings remain attributed to this identity.`) && event.preventDefault()}><input type="hidden" name="userId" value={account.id} /><button class="button small danger-button" type="submit" disabled={!data.user.adminMode || !account.active || isLastActiveAdmin(account)}>Deactivate</button></form></td>
        </tr>
      {/each}
    </tbody></table></div>
  </section>
  <section class="panel"><h2>Daily Backups</h2><p>Scheduled daily at 2:00 a.m. server-local time. Keep the 3 most recent verified archives in the separate backup mount.</p>
    <p class="muted">Daily backups run at the configured server-local time. Manual verified backups and three-archive retention are also available.</p>
    <form method="POST" action="/?/backupNow"><button class="button" type="submit" disabled={!data.user.adminMode}>Run Backup Now</button></form>
    <div class="table-wrap"><table><thead><tr><th>Archive</th><th>Size</th><th>Status</th></tr></thead><tbody>
      {#each data.backups as backup}
        <tr><td class="mono">{backup.name}</td><td>{(backup.size / 1024 / 1024).toFixed(2)} MB</td><td>Verified</td></tr>
      {:else}<tr><td colspan="3">No successful backups yet.</td></tr>{/each}
    </tbody></table></div>
  </section>

{:else if data.screen === 'logs'}
  <h1>Operational Logs</h1><p class="muted">Structured completion entries. Passwords and personal-note text are excluded.</p>
  {#each data.logs as entry}
    <pre class={`log-entry log-${entry.level}`}>{JSON.stringify(entry, null, 2)}</pre>
  {:else}<p class="panel empty">No operation log entries yet.</p>{/each}
{:else}
  <div class="panel empty"><h1>Polish not found</h1><a class="button" href="/">Back to inventory</a></div>
{/if}
