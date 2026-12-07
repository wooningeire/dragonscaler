import type PocketBase from "pocketbase";
import {
    Collections,
    type AccountRecord,
    type IdentityRecord,
} from "#lib/pb/PocketBaseTypes.ts";
import { getPocketbaseFileUrl } from "#lib/pb/pocketbase.ts";
import { createOrUpdateRecord, isRecordId } from "#lib/pb/util.ts";
import type { IdentitySummary } from "./Identity.ts";


export const accountAvatarUrl = (account: AccountRecord | null) => {
    if (account === null || account.avatar === undefined || account.avatar === "") return null;

    return getPocketbaseFileUrl({
        collection: Collections.Accounts,
        recordId: account.id,
        filename: account.avatar,
    });
};


export const identitySummary = (
    identity: IdentityRecord,
    accountsById: Map<string, AccountRecord>,
): IdentitySummary => {
    const accountIds = (identity.account_ids ?? []).filter(isRecordId);
    const fallbackAccount = accountIds
        .map(accountId => accountsById.get(accountId) ?? null)
        .find(account => account !== null) ?? null;

    return {
        id: identity.id,
        identityId: identity.id,
        accountId: fallbackAccount?.id ?? accountIds[0] ?? null,
        name: identity.display_name,
        avatarUrl: identity.avatar === undefined || identity.avatar === ""
            ? accountAvatarUrl(fallbackAccount)
            : getPocketbaseFileUrl({
                collection: Collections.Identities,
                recordId: identity.id,
                filename: identity.avatar,
            }),
    };
};


export const legacyIdentitySummary = (account: AccountRecord): IdentitySummary => {
    return {
        id: `legacy-account:${account.id}`,
        identityId: null,
        accountId: account.id,
        name: account.username,
        avatarUrl: accountAvatarUrl(account),
    };
};


export const loadAccountsById = async (pb: PocketBase, accountIds: Set<string>) => {
    const accountEntries = await Promise.all([...accountIds].map(async accountId => {
        try {
            const account = await pb.collection(Collections.Accounts).getOne<AccountRecord>(accountId);

            return [accountId, account] as const;
        } catch (error) {
            console.error(error);

            return null;
        }
    }));

    return new Map(accountEntries.filter(entry => entry !== null));
};


export class IdentityPersistence {
    private readonly defaultIdentityWrites = new Map<string, Promise<IdentitySummary>>();


    constructor(private readonly pb: PocketBase) {}

    async getDefaultIdentity(accountId: string | null) {
        if (accountId === null) throw new Error("not authenticated");

        return await this.runDefaultIdentityWrite(accountId, async () => {
            const account = await this.pb.collection(Collections.Accounts).getOne<AccountRecord>(accountId);
            const identities = await this.pb.collection(Collections.Identities).getFullList<IdentityRecord>({
                filter: this.pb.filter(
                    "account_ids.id = {:accountId}",
                    {accountId},
                ),
                sort: "created",
            });
            const accountsById = new Map([[account.id, account]]);

            if (identities.length > 0) {
                return identitySummary(
                    identities[0],
                    accountsById,
                );
            }

            const identity = await createOrUpdateRecord<IdentityRecord>(
                this.pb,
                Collections.Identities,
                account.id,
                {
                    display_name: account.username,
                    account_ids: [account.id],
                },
            );

            return identitySummary(
                identity,
                accountsById,
            );
        });
    }

    private runDefaultIdentityWrite(
        accountId: string,
        write: () => Promise<IdentitySummary>,
    ) {
        const existingWrite = this.defaultIdentityWrites.get(accountId);
        if (existingWrite !== undefined) return existingWrite;

        const writePromise = write().finally(() => {
            if (this.defaultIdentityWrites.get(accountId) === writePromise) {
                this.defaultIdentityWrites.delete(accountId);
            }
        });
        this.defaultIdentityWrites.set(
            accountId,
            writePromise,
        );

        return writePromise;
    }
}
