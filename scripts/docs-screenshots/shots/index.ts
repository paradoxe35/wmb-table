import { assistantShots } from './assistant';
import { libraryShots } from './library';
import { readingShots } from './reading';
import { settingsShots } from './settings';
import { setupShots } from './setup';
import { studyShots } from './study';
import type { Shot } from './types';
import { updateShots } from './updates';

const [historyShot, ...otherStudyShots] = studyShots;
const isBookShot = (shot: Shot) => shot.name.startsWith('books-');

/**
 * In the order they run. History comes before anything opens another tab (each opened
 * document is recorded), the books after the reading views because they open a Building
 * Stone in a new tab, and the Assistant last because its answer edits a subject and a note.
 */
export const shots: Shot[] = [
    ...setupShots,
    historyShot,
    ...libraryShots.filter((shot) => !isBookShot(shot)),
    ...readingShots,
    ...otherStudyShots,
    ...libraryShots.filter(isBookShot),
    ...settingsShots,
    ...updateShots,
    ...assistantShots,
];
