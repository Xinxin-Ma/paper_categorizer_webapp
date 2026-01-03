import { PDFParse } from 'pdf-parse';
import { createClient } from '@insforge/sdk';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const papersDir = path.join(__dirname, 'papers');
const inboxDir = path.join(papersDir, 'Inbox');

const client = createClient({
  baseUrl: 'https://4ytx4mps.us-west.insforge.app',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OC0xMjM0LTU2NzgtOTBhYi1jZGVmMTIzNDU2NzgiLCJlbWFpbCI6ImFub25AaW5zZm9yZ2UuY29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc0MDUyNTB9.hSZ7OQXF6buUf95G4lzANSm7zlcQ3l8KcGOya7EB_SI'
});

async function extractPaperTitle(pdfText) {
  if (!pdfText || pdfText.length < 50) return null;

  const prompt = `Extract the paper title from this text. Return ONLY the title, nothing else.

Text (first 1500 chars):
${pdfText.substring(0, 1500)}

Paper Title:`;

  try {
    const completion = await client.ai.chat.completions.create({
      model: 'openai/gpt-4o',
      messages: [{ role: 'user', content: prompt }],
      maxTokens: 100,
      temperature: 0
    });

    let title = completion.choices[0].message.content.trim();
    // Clean up
    title = title.replace(/^["']|["']$/g, '').replace(/\n/g, ' ').trim();
    return title;
  } catch (e) {
    return null;
  }
}

function sanitizeFilename(title) {
  // Remove invalid characters, keep reasonable length
  return title
    .replace(/[^a-zA-Z0-9()\s\-_.,]/g, '')
    .replace(/\s+/g, '_')
    .substring(0, 150)
    .trim();
}

async function reorganize() {
  const folders = fs.readdirSync(papersDir).filter(f =>
    f !== 'Inbox' && fs.statSync(path.join(papersDir, f)).isDirectory()
  );

  let processed = 0;
  let errors = 0;

  for (const folder of folders) {
    const folderPath = path.join(papersDir, folder);
    const files = fs.readdirSync(folderPath).filter(f => f.endsWith('.pdf'));

    for (const file of files) {
      const filePath = path.join(folderPath, file);
      console.log(`[${processed + 1}] Processing: ${file}`);

      try {
        const pdf = fs.readFileSync(filePath);
        const parser = new PDFParse({ data: pdf });
        const result = await parser.getText();

        const title = await extractPaperTitle(result.text);

        let newFileName;
        if (title && title.length > 5) {
          newFileName = `${sanitizeFilename(title)}.pdf`;
          console.log(`  Title: ${title}`);
        } else {
          newFileName = file;
          console.log(`  (Could not extract title, keeping original)`);
        }

        const newPath = path.join(inboxDir, newFileName);

        // Handle duplicate filenames
        let counter = 1;
        let finalPath = newPath;
        while (fs.existsSync(finalPath)) {
          const ext = path.extname(newFileName);
          const name = path.basename(newFileName, ext);
          finalPath = path.join(inboxDir, `${name}_${counter}${ext}`);
          counter++;
        }

        fs.renameSync(filePath, finalPath);
        console.log(`  -> Moved to Inbox as: ${path.basename(finalPath)}`);
        processed++;

      } catch (e) {
        console.error(`  Error: ${e.message}`);
        // Still move with original name
        try {
          const newPath = path.join(inboxDir, file);
          fs.renameSync(filePath, newPath);
          processed++;
        } catch (e2) {
          console.error(`  Could not move file: ${e2.message}`);
          errors++;
        }
      }
    }
  }

  console.log(`\n========================================`);
  console.log(`Reorganization Complete!`);
  console.log(`Processed: ${processed} papers`);
  console.log(`Errors: ${errors}`);
  console.log(`All papers now in: ${inboxDir}`);
  console.log(`========================================\n`);
}

reorganize().catch(console.error);
