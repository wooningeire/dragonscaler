<script lang="ts">
import { store } from "#lib/types/Store.svelte";
import Button from "#lib/components/Button.svelte";
import { ClientResponseError, type RecordAuthResponse } from "pocketbase";
import { Collections } from "#lib/types/PocketBaseTypes.ts";


let err = $state<string | null>(null);
let signinPromise = $state<Promise<RecordAuthResponse> | null>(null);

const DISCORD_LOGIN_TIMEOUT_MESSAGE = "The sign-in server did not respond. Try again in a moment.";
class DiscordLoginTimeoutError extends Error {
    constructor() {
        super(DISCORD_LOGIN_TIMEOUT_MESSAGE);
        this.name = "DiscordLoginTimeoutError";
    }
}

const DISCORD_LOGIN_EXCHANGE_TIMEOUT_MS = 15_000;
const fetchDiscordOAuthExchange: typeof fetch = async (
    input,
    init,
) => {
    const abortController = new AbortController();
    let timedOut = false;
    const abortFromRequest = () => abortController.abort(init?.signal?.reason);
    const timeoutId = setTimeout(
        () => {
            timedOut = true;
            abortController.abort();
        },
        DISCORD_LOGIN_EXCHANGE_TIMEOUT_MS,
    );

    if (init?.signal?.aborted) {
        abortFromRequest();
    } else {
        init?.signal?.addEventListener("abort", abortFromRequest, {once: true});
    }

    try {
        return await fetch(
            input,
            {
                ...init,
                signal: abortController.signal,
            },
        );
    } catch (error) {
        if (timedOut) throw new DiscordLoginTimeoutError();

        throw error;
    } finally {
        clearTimeout(timeoutId);
        init?.signal?.removeEventListener("abort", abortFromRequest);
    }
};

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
                fetch: fetchDiscordOAuthExchange,
            });

        store.databaseStore.userRecord = authResult.record;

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
            if (
                error instanceof DiscordLoginTimeoutError
                || (
                    error instanceof ClientResponseError
                    && error.originalError instanceof DiscordLoginTimeoutError
                )
            ) {
                err = DISCORD_LOGIN_TIMEOUT_MESSAGE;
            }

            else {
                err = `signin failed :( - ${error.message}`;
            }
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
        buttonStyle="icon"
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
</style>