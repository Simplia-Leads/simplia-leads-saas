import { SyncService } from './SyncService';
import { getChatwootAccountId } from '../lib/chatwootRuntimeConfig';

async function run() {
    console.log("--- MANUAL BOOTSTRAP START ---");
    console.log("Using Chatwoot Account ID:", getChatwootAccountId());
    try {
        await SyncService.bootstrap();
        console.log("--- MANUAL BOOTSTRAP SUCCESS ---");
    } catch (err) {
        console.error("--- MANUAL BOOTSTRAP FAILED ---", err);
    }
}

run();
