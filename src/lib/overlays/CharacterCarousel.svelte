<script lang="ts">
import CharacterCard from "./CharacterCard.svelte";
import { store } from "#lib/Store.svelte";
</script>

<character-carousel>
    {#each store.characterManager.displayCharacters as character (character)}
        <CharacterCard {character} />
    {/each}
</character-carousel>

<style lang="scss">
character-carousel {
    display: flex;

    gap: 1.5em;

    min-width: 0;
    padding: 2em;

    overflow-x: auto;
    overflow-y: hidden;
}
</style>
