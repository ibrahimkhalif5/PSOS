import { homedir } from 'node:os';
import { join } from 'node:path';
import { prepareKan82 } from '../test/kan82Fixtures.js';

const { collectionPath, run } = await prepareKan82(join(homedir(), 'Postman', 'files'));
console.log('Import in Postman Desktop: ' + collectionPath);
console.log('Run ParentSOS KAN-82 - ' + run.slice(0, 8) + ' with one iteration, 4000 ms delay and no data file.');
