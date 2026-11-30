<script lang="ts">
import AuthorBadge from "./AuthorBadge.svelte";
import type { Character } from "#lib/character/Character.svelte";
import Separator from "#lib/components/Separator.svelte";

let {
    character,
}: {
    character: Character,
} = $props();
</script>

<character-label>
    <character-label-name>
        {character.name}
    </character-label-name>

    {#if character.sonaIdentities.length > 0}
        <character-label-identity-list>
            Sona of
            {#each character.sonaIdentities as identity (identity.id)}
                <AuthorBadge
                    name={identity.name}
                    avatarUrl={identity.avatarUrl}
                />
            {/each}
        </character-label-identity-list>

        <Separator />
    {/if}
        
    {#if character.ownerIdentities.length > 0}
        <character-label-identity-list>
            {#each character.ownerIdentities as identity (identity.id)}
                <AuthorBadge
                    name={identity.name}
                    avatarUrl={identity.avatarUrl}
                />
            {/each}
        </character-label-identity-list>
    {/if}
</character-label>

<style lang="scss">
character-label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;

    text-align: left;
}

character-label-name {
    font-size: 1.5em;
}

character-label-identity-list {
    display: flex;
    flex-direction: column;
    gap: 0.375em;
}
</style>
