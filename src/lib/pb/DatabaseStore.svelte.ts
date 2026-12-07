import PocketBase, { type AuthRecord } from "pocketbase";
import { CharacterPersistence, canEditCharacter } from "#lib/character/Character.pb.ts";
import type { Character } from "#lib/character/Character.svelte.ts";
import { IdentityPersistence, accountAvatarUrl } from "#lib/character/Identity.pb.ts";
import { loadCharacters } from "#lib/character/loadCharacters.pb.ts";
import type { AccountRecord } from "./PocketBaseTypes.ts";
import { pocketbaseUrl } from "./pocketbase.ts";


export class DatabaseStore {
    readonly pb = new PocketBase(pocketbaseUrl);
    private readonly identities = new IdentityPersistence(this.pb);
    private readonly characters = new CharacterPersistence(this.pb, this.identities);
    userRecord = $state<AuthRecord>(null);


    constructor() {
        this.syncClientAuthCookie();
    }

    loadUserRecord() {
        this.loadClientAuthCookieFallback();

        if (!this.pb.authStore.isValid) {
            this.pb.authStore.clear();
        }

        this.userRecord = this.pb.authStore.record;
    }

    logout() {
        this.pb.authStore.clear();

        this.userRecord = null;
    }

    canEditCharacter(character: Character) {
        return canEditCharacter(character, this.userRecord?.id ?? null);
    }

    loadCharacterData() {
        return loadCharacters(this.pb);
    }

    createCharacter(character: Character) {
        return this.characters.createCharacter(character, this.userRecord?.id ?? null);
    }

    updateCharacter(character: Character) {
        return this.characters.updateCharacter(character, this.userRecord?.id ?? null);
    }

    deleteCharacter(character: Character) {
        return this.characters.deleteCharacter(character);
    }

    getDefaultIdentityForCurrentAccount() {
        return this.identities.getDefaultIdentity(this.userRecord?.id ?? null);
    }

    createOwnerIdentityObject() {
        return this.getDefaultIdentityForCurrentAccount();
    }

    currentAccountName() {
        return this.currentAccountRecord()?.username ?? "Account";
    }

    currentAccountAvatarUrl() {
        const account = this.currentAccountRecord();

        return accountAvatarUrl(account);
    }

    private currentAccountRecord() {
        return this.userRecord as AccountRecord | null;
    }

    private syncClientAuthCookie() {
        if (typeof document === "undefined") return;

        this.pb.authStore.onChange(() => this.writeClientAuthCookie());

        if (this.pb.authStore.token !== "") {
            this.writeClientAuthCookie();
        }
    }

    private writeClientAuthCookie() {
        document.cookie = this.pb.authStore.exportToCookie({
            httpOnly: false,
            sameSite: "lax",
            secure: window.location.protocol === "https:",
        });
    }

    private loadClientAuthCookieFallback() {
        if (
            typeof document === "undefined"
            || this.pb.authStore.record !== null
            || !document.cookie.includes("pb_auth=")
        ) {
            return;
        }

        this.pb.authStore.loadFromCookie(document.cookie);
    }
}
