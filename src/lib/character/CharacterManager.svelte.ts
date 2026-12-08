import { Character } from "./Character.svelte";
import type { IdentitySummary } from "./Identity";

export const compareCharactersBySortingAltitude = (
    a: Character,
    b: Character,
) => a.sortingAltitude - b.sortingAltitude;

export class CharacterManager {
    characters = $state<Character[]>([]);
    editingCharacter = $state<Character | null>(null);

    logPerspective = $state(false);

    displayCharacters = $derived.by(() => (
        this.characters.toSorted(compareCharactersBySortingAltitude)
    ));

    addCharacter = (character: Character) => {
        this.characters.push(character);
    };

    editCharacter = (character: Character) => {
        this.editingCharacter = character;
    };

    stopEditingCharacter = () => {
        this.editingCharacter = null;
    };

    removeCharacter = (character: Character) => {
        const characterIndex = this.characters.indexOf(character);

        if (characterIndex >= 0) {
            this.characters.splice(
                characterIndex,
                1,
            );
        }

        if (this.editingCharacter === character) {
            this.editingCharacter = null;
        }
    };

    beginNewCharacter = (ownerIdentity: IdentitySummary) => {
        const newCharacter = new Character({
            ownerIdentities: [ownerIdentity],
            uploaded: false,
        });
        this.addCharacter(newCharacter);
        this.editCharacter(newCharacter);
    };
}
