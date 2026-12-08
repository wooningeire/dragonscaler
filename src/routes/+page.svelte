<script lang="ts">
import "./index.scss";

import CharacterEditMenu from "../lib/overlays/CharacterEditMenu.svelte";
import ControlsDock from "../lib/overlays/ControlsDock.svelte";
import CharacterViewport from "../lib/viewport/CharacterViewport.svelte";
import { onMount } from "svelte";
import { store } from "#lib/Store.svelte";

onMount(() => {
    store.databaseStore.loadUserRecord();
    store.loadCharacters();
});
</script>

<main>
    <CharacterViewport />

    <ControlsDock />
</main>

<style lang="scss">
main {
    width: 100vw;
    height: 100vh;

    display: grid;
    grid-template-rows: 1fr 20em;
    place-items: stretch;

    background: radial-gradient(oklch(0.995 0.01 130), oklch(0.975 0.05 150));
}

character-editor {
    display: grid;
    justify-items: center;
    align-items: start;
    overflow: auto;
}
</style>
