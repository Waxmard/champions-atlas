<script lang="ts">
  import X from '@lucide/svelte/icons/x';
  import { normalize, type Member } from '#lib/catalog.js';
  import type { CurrentSetChoice } from '#lib/current-sets.js';
  import { effectText } from '#lib/movepools.js';
  import { baseForm, type FormChoice } from '#lib/pokemon-names.js';
  import type { CatalogSuggestion } from '#lib/workbench.js';
  import ItemIcon from '#lib/components/ItemIcon.svelte';
  import PokemonPicker from '#lib/components/PokemonPicker.svelte';
  import SuggestionList from '#lib/components/SuggestionList.svelte';
  import SuggestionRow from '#lib/components/SuggestionRow.svelte';
  import type { EditableSetField } from '#lib/components/MemberCard.svelte';
  import { Button } from '#lib/components/ui/button/index.js';

  interface Props {
    item: string;
    ability: string;
    items: CatalogSuggestion[];
    filteredItems: CatalogSuggestion[];
    filteredAbilities: CatalogSuggestion[];
    hasMoreItems: boolean;
    hasMoreAbilities: boolean;
    onshowmoreitems: () => void;
    onshowmoreabilities: () => void;
    inGameMember?: Member;
    error: string;
    errorField: EditableSetField | null;
    onitemchange: (val: string) => void;
    onabilitychange: (val: string) => void;
    oningame?: (choice: CurrentSetChoice, displayed: Member) => void;
    oncommit: (blurOnSuccess?: boolean) => void;
    forms: FormChoice[];
    onformchange: (pokemon: string) => void;
  }

  let {
    item,
    ability,
    items,
    filteredItems,
    filteredAbilities,
    hasMoreItems,
    hasMoreAbilities,
    onshowmoreitems,
    onshowmoreabilities,
    inGameMember,
    error,
    errorField,
    onitemchange,
    onabilitychange,
    oningame,
    oncommit,
    forms,
    onformchange,
  }: Props = $props();

  const itemEffect = $derived(effectText('item', item));

  function choose(field: 'item' | 'ability', opt: CatalogSuggestion) {
    if (opt.inGame) {
      if (inGameMember) oningame?.({ kind: field }, inGameMember);
      return;
    }
    (field === 'item' ? onitemchange : onabilitychange)(opt.value);
    oncommit(true);
  }
</script>

{#snippet clear(
  field: 'item' | 'ability',
  onvaluechange: (value: string) => void
)}
  <Button
    variant="quiet"
    size="icon-compact"
    class="-me-2"
    aria-label={`Clear ${field}`}
    onpointerdown={(event) => event.preventDefault()}
    onclick={(event) => {
      event.preventDefault();
      event.stopPropagation();
      onvaluechange('');
      oncommit(true);
    }}
  >
    <X class="size-4" />
  </Button>
{/snippet}

{#snippet suggestions(
  field: 'item' | 'ability',
  label: string,
  options: CatalogSuggestion[],
  hasMore: boolean,
  onshowmore: () => void
)}
  <SuggestionList
    id={`set-${field}-suggestions`}
    label={`${label} suggestions`}
    count={options.length}
    {hasMore}
    {onshowmore}
  >
    {#each options as opt (opt.value)}
      <SuggestionRow
        label={`Use ${opt.value}${opt.inGame ? ' in-game' : opt.favorite ? ' favorite' : ''} ${field}`}
        glyph={field === 'item'
          ? { kind: 'item', value: opt.value }
          : undefined}
        primary={opt.value}
        effect={effectText(field, opt.value)}
        secondary={[
          opt.original ? 'Original' : '',
          opt.inGame ? 'In-game' : '',
          opt.favorite ? 'Favorite' : '',
        ]
          .filter(Boolean)
          .join(' · ')}
        selected={field === 'ability' &&
          normalize(opt.value) === normalize(ability)}
        onclick={() => choose(field, opt)}
      />
    {/each}
  </SuggestionList>
{/snippet}

<section class="enter-fade grid gap-5">
  {#if forms.length}
    <div class="min-w-0">
      <p class="term">Form</p>
      <SuggestionList
        id="set-form-choices"
        label="Form choices"
        count={forms.length}
      >
        {#each forms as choice (choice.pokemon)}
          <SuggestionRow
            label={`Use ${choice.label} form`}
            glyph={{ kind: 'pokemon', value: baseForm(choice.pokemon) }}
            primary={choice.label}
            selected={choice.selected}
            onclick={() => onformchange(choice.pokemon)}
          />
        {/each}
      </SuggestionList>
    </div>
  {/if}
  <div class="grid gap-4 sm:grid-cols-2">
    <div class="min-w-0">
      <div class="flex min-h-11 items-center gap-2">
        <p class="term min-w-0 flex-1">Ability</p>
        {#if ability}{@render clear('ability', onabilitychange)}{/if}
      </div>
      {@render suggestions(
        'ability',
        'Ability',
        filteredAbilities,
        hasMoreAbilities,
        onshowmoreabilities
      )}
    </div>

    <div class="min-w-0">
      <p class="term">Item</p>
      <div class="mt-1.5 flex min-h-11 items-center gap-2">
        <span
          class="grid size-7 shrink-0 place-items-center"
          aria-hidden="true"
        >
          <ItemIcon {item} size={20} />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold">
            {item || 'No item'}
          </span>
          {#if itemEffect}
            <span class="block text-tiny leading-tight text-base-content/70">
              {itemEffect}
            </span>
          {/if}
        </span>
        {#if item}{@render clear('item', onitemchange)}{/if}
      </div>
      <div class="mt-1.5">
        <PokemonPicker
          kind="item"
          options={items.map(({ value }) => value)}
          onselect={(name) => {
            const opt = items.find(({ value }) => value === name);
            if (opt) choose('item', opt);
          }}
          label="Find an item"
          placeholder="Find an item…"
          empty="No matching items."
          effect={(name) => effectText('item', name)}
          portal={false}
        />
      </div>
      {@render suggestions(
        'item',
        'Item',
        filteredItems,
        hasMoreItems,
        onshowmoreitems
      )}
    </div>
  </div>

  {#if error && (errorField === 'item' || errorField === 'ability')}
    <p
      role="alert"
      tabindex="-1"
      class="text-body leading-relaxed"
      style="color: var(--color-error-content)"
    >
      {error}
    </p>
  {/if}
</section>
