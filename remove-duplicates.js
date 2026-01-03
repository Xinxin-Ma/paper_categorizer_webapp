import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const papersDir = path.join(__dirname, 'papers');

function getFileHash(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(data).digest('hex');
}

async function removeDuplicatesInFolders() {
  const categories = fs.readdirSync(papersDir).filter(f => {
    const p = path.join(papersDir, f);
    return fs.statSync(p).isDirectory() && f !== 'Inbox';
  });

  let totalDuplicates = 0;
  let totalProcessed = 0;

  for (const category of categories) {
    const categoryPath = path.join(papersDir, category);
    const files = fs.readdirSync(categoryPath).filter(f => f.endsWith('.pdf'));

    if (files.length === 0) continue;

    console.log(`\n📁 ${category} (${files.length} files)`);

    // Track seen hashes
    const seen = new Map(); // hash -> filename (first occurrence)
    const duplicates = [];

    for (const file of files) {
      const filePath = path.join(categoryPath, file);
      totalProcessed++;

      try {
        const hash = getFileHash(filePath);

        if (seen.has(hash)) {
          console.log(`  ❌ Duplicate: ${file} (same as ${seen.get(hash)})`);
          duplicates.push({ file, original: seen.get(hash) });
          fs.unlinkSync(filePath);
          totalDuplicates++;
        } else {
          seen.set(hash, file);
        }
      } catch (e) {
        console.log(`  ⚠️  Error reading ${file}: ${e.message}`);
      }
    }

    if (duplicates.length === 0) {
      console.log(`  ✓ No duplicates found`);
    } else {
      console.log(`  🗑️  Removed ${duplicates.length} duplicate(s)`);
    }
  }

  console.log(`\n========================================`);
  console.log(`Duplicate Removal Complete!`);
  console.log(`Total files processed: ${totalProcessed}`);
  console.log(`Duplicates removed: ${totalDuplicates}`);
  console.log(`========================================\n`);
}

removeDuplicatesInFolders().catch(console.error);
