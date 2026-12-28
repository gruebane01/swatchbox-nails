import { resolve } from 'node:path';
import { restoreBackup } from '../src/lib/server/backup/restore';

const archive = process.argv[2];
if (!archive || process.env.RESTORE_CONFIRM !== 'YES') {
  console.error('Stop the Swatchbox app first, then run: RESTORE_CONFIRM=YES npm run restore -- <backup.tar.gz>');
  console.error('Restore replaces the live database and photos. Review the selected archive before confirming.');
  process.exitCode = 1;
} else {
  try {
    await restoreBackup(resolve(archive));
    console.log('Backup restored. Start Swatchbox to use the restored data.');
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Restore failed.');
    process.exitCode = 1;
  }
}
