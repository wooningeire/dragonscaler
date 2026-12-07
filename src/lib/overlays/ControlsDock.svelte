<script lang="ts">
import { store } from "#lib/Store.svelte.ts";
import Button from "#lib/components/Button.svelte";
import Slider from "#lib/components/Slider.svelte";
    import CharacterCarousel from "./CharacterCarousel.svelte";
import DiscordSignin from "./DiscordSignin.svelte";

const currentAccountName = $derived(store.databaseStore.currentAccountName());
const currentAccountAvatarUrl = $derived(store.databaseStore.currentAccountAvatarUrl());

</script>

<controls-dock>
    <user-controls>
        {#if store.databaseStore.userRecord !== null}
            <Button
                onclick={() => store.databaseStore.logout()}
            >
                {#if currentAccountAvatarUrl !== null}
                    <img
                        src={currentAccountAvatarUrl}
                        alt="{currentAccountName} icon"
                        class="user-icon"
                    />
                {:else}
                    {currentAccountName}
                {/if}
            </Button>
        {:else}
            <DiscordSignin />
        {/if}

        <Button
            onclick={() => void store.beginNewCharacter()}
            disabled={store.characterManager.editingCharacter !== null || store.databaseStore.userRecord === null}
            buttonStyle="icon"
        >Add character</Button>

        <label>
            <input
                type="checkbox"
                bind:checked={store.characterManager.logPerspective}
            />

            Logarithmic
        </label>

        <Slider
            label="Spacing"
            min={0}
            max={1}
            step={0.01}
            bind:value={store.characterManager.spacingFac}
        />

        <Slider
            label="Silhouette fac"
            min={0}
            max={1}
            step={0.01}
            bind:value={store.accentSilhouetteFac}
        />
    </user-controls>

    <separator-></separator->

    <CharacterCarousel />
</controls-dock>

<style lang="scss">
controls-dock {
    position: relative;
    display: flex;
    align-items: stretch;

    border-top: 2px solid oklch(1 0 0);

    background: radial-gradient(
        oklch(0.95 0.09 150 / 0.75),
        oklch(0.8 0.1 170 / 0.75)
    );
    background-size: 100% 400%;
    background-position: 0 50%;
    box-shadow: 0 2rem 2rem 2rem oklch(0.65 0.11 170 / 0.25);
}

user-controls {
    flex-basis: 20rem;
    flex-grow: 0;
    flex-shrink: 0;

    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.5rem;

    padding: 2em 0;
    margin-left: 3rem;
}

separator- {
    flex-basis: 2px;
    flex-grow: 0;
    flex-shrink: 0;

    display: block;
    margin: 1rem 0;
    margin-left: 2rem;
    
    background: linear-gradient(
        oklch(0 0 0 / 0),
        oklch(0.7 0.1 180) 1rem,
        oklch(0.7 0.1 180) calc(100% - 1rem),
        oklch(0 0 0 / 0)
    );
}

:global(character-carousel) {
    flex-basis: 0;
    flex-grow: 1;
    flex-shrink: 1;
}

.user-icon {
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
}
</style>
