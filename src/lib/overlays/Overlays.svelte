<script lang="ts">
import { store } from "#lib/types/Store.svelte";
import Button from "#lib/components/Button.svelte";
import Slider from "#lib/components/Slider.svelte";
import BottomDock from "./BottomDock.svelte";
import DiscordSignin from "./DiscordSignin.svelte";

const currentAccountName = $derived(store.databaseStore.currentAccountName());
const currentAccountAvatarUrl = $derived(store.databaseStore.currentAccountAvatarUrl());

</script>

<overlays-panel>
    <div class="gizmos">
        <div class="gizmos-bottom-left">
            {#if store.databaseStore.userRecord !== null}
                <Button
                    onclick={() => store.databaseStore.logout()}
                    buttonStyle="icon"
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
        </div>

        <div class="gizmos-bottom-right">
            <label>
                <input
                    type="checkbox"
                    bind:checked={store.characterManager.logPerspective}
                />

                Logarithmic
            </label>

            <label>
                <input
                    type="checkbox"
                    bind:checked={store.gridlinesOnTop}
                />

                Gridlines on top
            </label>

            <Slider
                label="Spacing"
                min={0}
                max={1}
                step={0.01}
                bind:value={store.characterManager.spacingFac}
            />
        </div>
    </div>

    <BottomDock />
</overlays-panel>

<style lang="scss">
$dock-bg-col: oklch(0.8 0.05 140 / 0.75);


overlays-panel {
    grid-area: 1/1;
    position: relative;

    display: grid;
    grid-template-rows: 1fr 40vh;
    
    pointer-events: none;
}

@media (max-width: 48rem) {
    overlays-panel {
        grid-template-rows: 1fr 50vh;
    }
}

.gizmos {
    grid-area: 1/1;

    display: grid;
    padding: 1rem;
    width: 100%;
    height: 100%;

}

.gizmos-bottom-left {
    grid-area: 1/1;

    align-self: flex-end;

    display: flex;
    align-items: flex-end;
    gap: 0.5rem;

    > :global(*) {
        pointer-events: auto;
    }
}

.user-icon {
    width: 3rem;
    height: 3rem;
    border-radius: 50%;
}

.gizmos-bottom-right {
    grid-area: 1/2;

    align-self: flex-end;
    justify-self: flex-end;
    
    display: flex;
    flex-direction: column;
    gap: 0.5rem;

    padding: 0.5rem 1rem;
    background: $dock-bg-col;
    border-radius: 1rem;

    box-shadow: 0 0.25rem 1rem 0.5rem oklch(0.75 0.05 140 / 0.5);
    backdrop-filter: blur(4px);
    
    > :global(*) {
        pointer-events: auto;
    }
}
</style>
