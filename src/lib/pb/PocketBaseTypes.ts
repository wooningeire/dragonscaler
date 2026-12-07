export enum Collections {
    Accounts = "users",
    Identities = "dragonscaler_identities",
}

export type PocketbaseCommonRecord = {
    id: string,
    created: string,
    updated: string,
    collectionId: string,
    collectionName: string,
};

export type AccountRecord = {
    username: string,
    avatar: string,
} & PocketbaseCommonRecord;

export type IdentityRecord = {
    display_name: string,
    account_ids?: string[],
    avatar?: string,
} & PocketbaseCommonRecord;
