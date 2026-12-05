<script lang="ts">
import { store } from "#lib/Store.svelte";
import Button from "#lib/components/Button.svelte";
import { type RecordAuthResponse } from "pocketbase";
import { Collections } from "#lib/pb/PocketBaseTypes";


let err = $state<string | null>(null);
let signinPromise = $state<Promise<RecordAuthResponse> | null>(null);

const promptSignin = () => {
    if (signinPromise !== null) return;

    err = null;
    signinPromise = (async () => {
        const pb = store.databaseStore.pb;

        const authResult = await pb.collection(Collections.Accounts)
            .authWithOAuth2({
                provider: "discord",
                scopes: ["identify"],
                requestKey: null,
            });

        store.databaseStore.userRecord = authResult.record;

        // update the user's avatar since it might've changed since last login
        const avatarUrl = authResult.meta!.avatarUrl;
        fetch(avatarUrl)
            .then(async response => {
                await pb.collection(Collections.Accounts)
                    .update(
                        authResult.record.id,
                        {
                            avatar: new File(
                                [await response.blob()],
                                new URL(avatarUrl).pathname.split("/").at(-1) ?? "avatar",
                            ),
                        },
                    );

                store.databaseStore.userRecord = await pb.collection(Collections.Accounts)
                    .getOne(authResult.record.id);
            });

        await store.databaseStore.getDefaultIdentityForCurrentAccount();

        return authResult;
    })()
        .catch((error: Error) => {
            err = `signin failed :( - ${error.message}`;
        })
        .finally(() => {
            signinPromise = null;
        });
};
</script>

<discord-signin>
    <discord-login-status
        class:error={err !== null}
        role="status"
        aria-live="polite"
        aria-atomic="true"
    >
        {signinPromise !== null
            ? "Waiting for Discord..."
            : err}
    </discord-login-status>

    <Button
        onclick={promptSignin}
        disabled={store.databaseStore.discordLoginPending}
        aria-busy={store.databaseStore.discordLoginPending}
        aria-describedby="discord-login-status"
        class="login-button"
    >
        {store.databaseStore.discordLoginPending
            ? "Waiting for Discord..."
            : "Sign in with Discord"}
    </Button>
</discord-signin>

<style lang="scss">
discord-signin {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
}

discord-login-status {
    min-height: 1rem;
    max-width: 18rem;

    margin: 0;

    color: oklch(0.35 0.03 140);
    font-size: 0.75rem;
    line-height: 1rem;

    &.error {
        color: oklch(0.45 0.18 25);
    }
}


:global(.login-button) {
    height: 3rem;
}
</style>