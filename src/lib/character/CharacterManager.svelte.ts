import { Character } from "./Character.svelte";
import type { IdentitySummary } from "./Identity";

export const computeCharacterPositionsX = (
    characters: Pick<Character, "viewportWidth">[],
    spacingFac: number,
) => {
    const positions: number[] = [];
    let currentRightEdgeX = 0;

    for (const [
        index,
        character,
    ] of characters.entries()) {
        const characterWidth = character.viewportWidth;

        if (index > 0) {
            currentRightEdgeX += characterWidth * spacingFac;
        }

        positions.push(currentRightEdgeX - characterWidth);
    }

    return positions;
};

export const compareCharactersBySortingAltitude = (
    a: Character,
    b: Character,
) => a.sortingAltitude - b.sortingAltitude;

export class CharacterManager {
    characters = $state<Character[]>([]);
    editingCharacter = $state<Character | null>(null);

    // 0 spacing: aligned at right edge
    // 1 spacing: one after another
    spacingFac = $state(1/3);

    logPerspective = $state(false);

    displayCharacters = $derived.by(() => (
        this.characters.toSorted(compareCharactersBySortingAltitude)
    ));

    positionsX = $derived.by(() => computeCharacterPositionsX(
        this.displayCharacters,
        this.spacingFac,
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
