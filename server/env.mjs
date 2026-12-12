import {existsSync} from 'node:fs';
// Never expose provider secrets through NEXT_PUBLIC_ variables.
if(existsSync('.env'))process.loadEnvFile('.env');
