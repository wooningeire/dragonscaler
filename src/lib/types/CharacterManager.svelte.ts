import { Character } from "./Character.svelte";
import type { IdentitySummary } from "./Identity";
import { characterViewportWidthForProjection } from "#lib/util/viewportProjection";

type CharacterSpacingInput = Pick<
    Character,
    "anchor" | "aspect" | "scaleFac" | "shoulderY"
>;

export const computeCharacterPositionsX = (
    characters: CharacterSpacingInput[],
    spacingFac: number,
    logPerspective = false,
) => {
    const positions: number[] = [];
    let currentRightEdgeX = 0;

    for (const [
        index,
        character,
    ] of characters.entries()) {
        const characterWidth = characterViewportWidthForProjection(
            character,
            logPerspective,
        );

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
    selectedCharacter = $state<Character | null>(null);
    editingCharacter = $state<Character | null>(null);

    // 0 spacing: right-aligned by image right edge; 1 spacing: one after another.
    spacingFac = $state(1/3);

    logPerspective = $state(false);

    displayCharacters = $derived.by(() => (
        this.characters.toSorted(compareCharactersBySortingAltitude)
    ));

    positionsX = $derived.by(() => computeCharacterPositionsX(
        this.displayCharacters,
        this.spacingFac,
        this.logPerspective,
    ));
    
    addCharacter = (character: Character) => {
        this.characters.push(character);
    };

    selectCharacter = (character: Character) => {
        this.selectedCharacter = character;
    };

    editCharacter = (character: Character) => {
        this.selectCharacter(character);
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

        if (this.selectedCharacter === character) {
            this.selectedCharacter = null;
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
