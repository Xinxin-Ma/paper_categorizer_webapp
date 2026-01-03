import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { categorizePaper, extractPdfText, extractPaperTitle, syncCategoryFolders, loadCategories } from './lib/categorizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Get file hash for duplicate detection
function getFileHash(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(data).digest('hex');
}

// Sanitize filename from title
function sanitizeFilename(title) {
  return title
    .replace(/[^a-zA-Z0-9()\s\-_.,]/g, '')
    .replace(/\s+/g, '_')
    .substring(0, 150)
    .trim();
}

// Check if paper already exists in categorized folders
function findDuplicate(inboxFilePath, papersDir) {
  const categories = loadCategories();
  const inboxHash = getFileHash(inboxFilePath);

  for (const category of categories) {
    const categoryPath = path.join(papersDir, category);
    if (!fs.existsSync(categoryPath)) continue;

    const files = fs.readdirSync(categoryPath).filter(f => f.endsWith('.pdf'));

    for (const file of files) {
      const filePath = path.join(categoryPath, file);
      const fileHash = getFileHash(filePath);

      if (inboxHash === fileHash) {
        return { exists: true, category, file };
      }
    }
  }

  return { exists: false };
}

// Generate summary markdown
function generateSummary(processedPapers, newCategories, duplicates) {
  const categories = loadCategories();
  const papersDir = path.join(__dirname, 'papers');

  // Count papers in each category
  const categoryCounts = {};
  for (const category of categories) {
    const categoryPath = path.join(papersDir, category);
    if (fs.existsSync(categoryPath)) {
      const files = fs.readdirSync(categoryPath).filter(f => f.endsWith('.pdf'));
      categoryCounts[category] = files.length;
    }
  }

  // Sort categories by paper count
  const sortedCategories = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1]);

  // Generate key findings
  const totalPapers = Object.values(categoryCounts).reduce((a, b) => a + b, 0);
  const totalNewCategories = newCategories.length;

  let keyFindings = `## Key Findings\n\n`;
  keyFindings += `- **Total Papers Processed**: ${processedPapers.length}\n`;
  keyFindings += `- **Duplicates Removed**: ${duplicates.length}\n`;
  keyFindings += `- **New Papers Added**: ${processedPapers.length}\n`;
  keyFindings += `- **Total Papers in Library**: ${totalPapers}\n`;
  keyFindings += `- **New Categories Created**: ${totalNewCategories}\n\n`;

  if (duplicates.length > 0) {
    keyFindings += `### Duplicates Removed\n`;
    for (const dup of duplicates) {
      keyFindings += `- **${dup.title}** (already in ${dup.category})\n`;
    }
    keyFindings += `\n`;
  }

  if (newCategories.length > 0) {
    keyFindings += `### New Categories\n`;
    for (const cat of newCategories) {
      keyFindings += `- **${cat}**\n`;
    }
    keyFindings += `\n`;
  }

  keyFindings += `### Top Categories by Paper Count\n`;
  for (const [cat, count] of sortedCategories.slice(0, 5)) {
    keyFindings += `${count}. **${cat}** - ${count} papers\n`;
  }

  // Build markdown
  let markdown = `# Paper Categorization Summary\n\n`;
  markdown += `**Generated**: ${new Date().toLocaleString()}\n\n`;

  markdown += keyFindings;
  markdown += `\n`;

  // Papers processed in this batch
  markdown += `## Papers Added (${processedPapers.length})\n\n`;
  markdown += `| Category | Paper Title |\n`;
  markdown += `|----------|-------------|\n`;
  for (const { category, isNew, paperTitle } of processedPapers) {
    const newTag = isNew ? ' 🆕' : '';
    markdown += `| **${category}**${newTag} | ${paperTitle} |\n`;
  }
  markdown += `\n`;

  // Current category distribution
  markdown += `## Current Category Distribution\n\n`;
  markdown += `| Category | Papers |\n`;
  markdown += `|----------|--------|\n`;
  for (const [cat, count] of sortedCategories) {
    markdown += `| ${cat} | ${count} |\n`;
  }

  return markdown;
}

// Process inbox (batch mode)
async function processInbox() {
  // Sync folders before processing
  syncCategoryFolders();

  const papersDir = path.join(__dirname, 'papers');
  const inboxDir = path.join(papersDir, 'Inbox');
  const files = fs.readdirSync(inboxDir).filter(f => f.endsWith('.pdf'));

  console.log(`Found ${files.length} papers in Inbox`);

  const processedPapers = [];
  const newCategories = [];
  const duplicates = [];

  for (const file of files) {
    const filePath = path.join(inboxDir, file);
    const originalName = file.replace('.pdf', '');

    console.log(`\nChecking: ${file}`);

    // Check for duplicates
    const duplicate = findDuplicate(filePath, papersDir);
    if (duplicate.exists) {
      console.log(`  ⚠️  Duplicate found in: ${duplicate.category}/${duplicate.file}`);
      console.log(`  Removing from Inbox...`);
      fs.unlinkSync(filePath);
      duplicates.push({ title: originalName, category: duplicate.category });
      continue;
    }

    // Extract PDF text
    let abstract = '';
    try {
      abstract = await extractPdfText(filePath);
    } catch (e) {
      console.log('  Could not extract PDF text');
    }

    // Extract actual paper title
    let paperTitle = originalName;
    if (abstract && abstract.length > 100) {
      try {
        const extractedTitle = await extractPaperTitle(abstract);
        if (extractedTitle && extractedTitle.length > 5) {
          paperTitle = extractedTitle;
          console.log(`  Title: ${paperTitle}`);
        }
      } catch (e) {
        // Use filename as fallback
      }
    }

    // Rename file with actual title
    const newFileName = `${sanitizeFilename(paperTitle)}.pdf`;
    if (newFileName !== file) {
      const newFilePath = path.join(inboxDir, newFileName);
      // Handle naming conflicts
      if (fs.existsSync(newFilePath)) {
        const timestamp = Date.now();
        const finalName = `${sanitizeFilename(paperTitle)}_${timestamp}.pdf`;
        fs.renameSync(filePath, path.join(inboxDir, finalName));
      } else {
        fs.renameSync(filePath, newFilePath);
      }
      console.log(`  Renamed to: ${newFileName}`);
    }

    // Categorize the paper
    const result = await categorizePaper(paperTitle, abstract);
    console.log(`  Category: ${result.category}${result.isNew ? ' (NEW!)' : ''}`);

    if (result.isNew && !newCategories.includes(result.category)) {
      newCategories.push(result.category);
    }

    processedPapers.push({ paperTitle, category: result.category, isNew: result.isNew });

    // Move to category folder
    const targetDir = path.join(papersDir, result.category);
    const targetFileName = newFileName !== file ? newFileName : file;
    const targetPath = path.join(targetDir, targetFileName);
    fs.renameSync(path.join(inboxDir, targetFileName), targetPath);
    console.log(`  Moved to: ${result.category}/`);
  }

  // Generate and save summary
  const summary = generateSummary(processedPapers, newCategories, duplicates);
  const summaryPath = path.join(__dirname, 'PAPERS_SUMMARY.md');
  fs.writeFileSync(summaryPath, summary);

  console.log(`\n========================================`);
  console.log(`Processing Complete!`);
  console.log(`New papers added: ${processedPapers.length}`);
  console.log(`Duplicates removed: ${duplicates.length}`);
  console.log(`New categories: ${newCategories.length}`);
  console.log(`Summary saved to: ${summaryPath}`);
  console.log(`========================================\n`);
}

// Check command line args
const args = process.argv.slice(2);
const mode = args[0];

if (mode === '--interactive') {
  console.log('Interactive mode. Use the web app instead: node server.js');
} else if (mode === '--web') {
  console.log('Starting web mode...');
  await import('./server.js');
} else {
  // Default: batch mode
  processInbox().catch(console.error);
}
