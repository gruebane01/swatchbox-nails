<script lang="ts">
  import { untrack } from 'svelte';
  interface Props {
    category: 'color' | 'finish' | 'effect';
    options: string[];
    selected: string[];
  }

  let { category, options, selected }: Props = $props();
  let values = $state(untrack(() => [...selected]));
  let previousSelected = untrack(() => [...selected]);
  let query = $state('');
  let open = $state(false);
  let activeIndex = $state(-1);
  const trimmedQuery = $derived(query.trim());
  const available = $derived(options.filter((option) =>
    !values.some((value) => value.toLocaleLowerCase() === option.toLocaleLowerCase())
    && (!trimmedQuery || option.toLocaleLowerCase().includes(trimmedQuery.toLocaleLowerCase()))
  ));
  const exactMatch = $derived(options.some((option) => option.toLocaleLowerCase() === trimmedQuery.toLocaleLowerCase()));
  const candidates = $derived([
    ...available.map((value) => ({ value, isNew: false })),
    ...(trimmedQuery && !exactMatch && !values.some((value) => value.toLocaleLowerCase() === trimmedQuery.toLocaleLowerCase())
      ? [{ value: trimmedQuery, isNew: true }]
      : [])
  ]);

  $effect(() => {
    const nextSelected = [...selected];
    if (nextSelected.length !== previousSelected.length
      || nextSelected.some((value, index) => value !== previousSelected[index])) {
      previousSelected = nextSelected;
      values = nextSelected;
    }
  });

  function choose(value: string) {
    const canonical = options.find((option) => option.toLocaleLowerCase() === value.toLocaleLowerCase()) ?? value.trim();
    if (canonical && !values.some((item) => item.toLocaleLowerCase() === canonical.toLocaleLowerCase())) {
      values = [...values, canonical];
    }
    query = '';
    activeIndex = -1;
    open = true;
  }

  function remove(index: number) {
    values = values.filter((_, position) => position !== index);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      open = false;
      activeIndex = -1;
    } else if (event.key === 'ArrowDown' && candidates.length) {
      event.preventDefault();
      open = true;
      activeIndex = (activeIndex + 1) % candidates.length;
    } else if (event.key === 'ArrowUp' && candidates.length) {
      event.preventDefault();
      open = true;
      activeIndex = activeIndex <= 0 ? candidates.length - 1 : activeIndex - 1;
    } else if ((event.key === 'Enter' || (event.key === 'Tab' && (trimmedQuery || activeIndex >= 0))) && open && candidates.length) {
      if (event.key === 'Enter') event.preventDefault();
      const option = candidates[activeIndex < 0 ? 0 : activeIndex];
      choose(option.value);
    } else if (event.key === 'Backspace' && !query && values.length) {
      remove(values.length - 1);
    }
  }
</script>

<div class="tag-picker" data-category={category}>
  {#each values as value, index}
    <input type="hidden" name={category} {value} />
    <span class="chip tag-choice">
      {value}
      <button class="tag-remove" type="button" aria-label={`Remove ${value}`} onclick={() => remove(index)}>×</button>
    </span>
  {/each}
  <input
    class="tag-typeahead"
    type="text"
    value={query}
    placeholder={`Type to add ${category}…`}
    aria-label={`Add ${category} tags`}
    autocomplete="off"
    role="combobox"
    aria-autocomplete="list"
    aria-expanded={open && candidates.length > 0}
    aria-controls={`tag-options-${category}`}
    aria-activedescendant={activeIndex >= 0 ? `tag-option-${category}-${activeIndex}` : undefined}
    onfocus={() => open = true}
    onblur={() => { open = false; activeIndex = -1; }}
    oninput={(event) => {
      query = event.currentTarget.value;
      activeIndex = -1;
      open = true;
    }}
    onkeydown={handleKeydown}
  />
  {#if open && candidates.length}
    <div id={`tag-options-${category}`} class="tag-options" role="listbox" tabindex="-1">
      {#each candidates as option, index}
        <button
          id={`tag-option-${category}-${index}`}
          class={activeIndex === index ? 'tag-option active' : 'tag-option'}
          type="button"
          tabindex="-1"
          role="option"
          aria-selected={activeIndex === index}
          onmousedown={(event) => event.preventDefault()}
          onclick={() => choose(option.value)}
        >
          {option.isNew ? `Create "${option.value}"` : option.value}
          {#if option.isNew}<span class="preset-tonal">New</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>
