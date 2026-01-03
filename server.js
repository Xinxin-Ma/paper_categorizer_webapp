import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import axios from 'axios';
import { fileURLToPath } from 'url';
import { categorizePaper, getCategories, syncCategoryFolders, extractPdfText, extractPaperTitle, loadCategories, sanitizeFilename } from './lib/categorizer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const papersDir = path.join(__dirname, 'papers');
const inboxDir = path.join(papersDir, 'Inbox');

const app = express();
const PORT = 3001;

// Ensure Inbox exists
if (!fs.existsSync(inboxDir)) {
  fs.mkdirSync(inboxDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

app.use(express.json({ limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// API: Get all categories
app.get('/api/categories', (req, res) => {
  try {
    res.json({ categories: getCategories() });
  } catch (error) {
    console.error('[ERROR] Categories endpoint:', error);
    res.status(500).json({ error: error.message });
  }
});

// API: Categorize by title only (original functionality)
app.post('/api/categorize', async (req, res) => {
  const { title, abstract } = req.body;

  if (!title) {
    return res.status(400).json({ error: 'Title is required' });
  }

  try {
    const result = await categorizePaper(title, abstract || '');
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Helper: Get file hash
function getFileHash(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('md5').update(data).digest('hex');
}

// Helper: Check for duplicate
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

// API: Upload and categorize a PDF file
app.post('/api/upload', upload.single('pdf'), async (req, res, next) => {
  console.log('[UPLOAD] Request received');

  if (!req.file) {
    console.log('[UPLOAD] No file in request');
    return res.status(400).json({ error: 'No file uploaded' });
  }

  console.log(`[UPLOAD] File received: ${req.file.originalname} (${req.file.size} bytes, ${req.file.mimetype})`);

  try {
    // Save to Inbox temporarily
    const tempPath = path.join(inboxDir, req.file.originalname);
    console.log(`[UPLOAD] Saving to: ${tempPath}`);
    fs.writeFileSync(tempPath, req.file.buffer);
    console.log('[UPLOAD] File saved successfully');

    // Process the paper
    console.log('[UPLOAD] Starting processing...');
    const result = await processPaper(tempPath, req.file.originalname);
    console.log('[UPLOAD] Processing complete, sending response');

    res.json(result);
  } catch (error) {
    console.error('[UPLOAD] Error:', error);
    console.error('[UPLOAD] Error stack:', error.stack);
    res.status(500).json({ error: error.message || 'Failed to process paper' });
  }
});

// API: Download from URL and categorize
app.post('/api/download', async (req, res) => {
  const { url } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'URL is required' });
  }

  try {
    // Convert arXiv abstract URL to PDF URL
    let downloadUrl = url;
    if (url.includes('arxiv.org/abs/')) {
      downloadUrl = url.replace('/abs/', '/pdf/') + '.pdf';
      console.log(`[DOWNLOAD] Converted arXiv URL: ${url} -> ${downloadUrl}`);
    }

    // Download file
    const response = await axios.get(downloadUrl, {
      responseType: 'arraybuffer',
      maxContentLength: 50 * 1024 * 1024,
      validateStatus: (status) => status < 500 // Accept 404 but handle it ourselves
    });

    // Check if we got HTML instead of PDF
    const content = Buffer.from(response.data);
    const contentType = response.headers['content-type'] || '';

    if (contentType.includes('text/html') || content.toString().substring(0, 20).includes('<!DOCTYPE')) {
      return res.status(400).json({
        error: 'URL did not return a PDF file',
        hint: 'Make sure the URL is a direct PDF link (e.g., https://arxiv.org/pdf/1706.06978.pdf)'
      });
    }

    if (response.status === 404) {
      return res.status(404).json({ error: 'PDF not found at the provided URL' });
    }

    if (response.status >= 400) {
      return res.status(response.status).json({ error: `HTTP ${response.status}: Failed to download` });
    }

    const filename = downloadUrl.split('/').pop() || 'paper.pdf';

    // Save to Inbox
    const tempPath = path.join(inboxDir, filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
    fs.writeFileSync(tempPath, response.data);

    // Process the paper
    const result = await processPaper(tempPath, path.basename(tempPath));

    res.json(result);
  } catch (error) {
    if (error.code === 'ENOTFOUND') {
      res.status(400).json({ error: 'Invalid URL or host not found' });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
});

// Process a single paper (extract title, categorize, move)
async function processPaper(filePath, originalName) {
  console.log(`[PROCESS] Starting: ${originalName}`);

  // Check for duplicates
  const duplicate = findDuplicate(filePath, papersDir);
  if (duplicate.exists) {
    console.log(`[PROCESS] Duplicate found, removing`);
    fs.unlinkSync(filePath);
    return {
      success: false,
      duplicate: true,
      category: duplicate.category,
      file: duplicate.file,
      message: `Duplicate found in ${duplicate.category}`
    };
  }

  // Extract PDF text
  let abstract = '';
  try {
    console.log(`[PROCESS] Extracting PDF text...`);
    abstract = await extractPdfText(filePath);
    console.log(`[PROCESS] Extracted ${abstract.length} chars`);
  } catch (e) {
    console.log(`[PROCESS] PDF extraction failed: ${e.message}`);
    // Continue without text extraction
  }

  // Extract actual paper title
  let paperTitle = originalName.replace('.pdf', '');
  if (abstract && abstract.length > 100) {
    try {
      console.log(`[PROCESS] Extracting paper title...`);
      const extractedTitle = await extractPaperTitle(abstract);
      if (extractedTitle && extractedTitle.length > 5) {
        paperTitle = extractedTitle;
        console.log(`[PROCESS] Title: ${paperTitle}`);
      }
    } catch (e) {
      console.log(`[PROCESS] Title extraction failed: ${e.message}`);
      // Use filename as fallback
    }
  }

  // Rename file with actual title
  const newFileName = `${sanitizeFilename(paperTitle)}.pdf`;
  const newPath = path.join(inboxDir, newFileName);

  // Handle naming conflicts
  let finalFileName = newFileName;
  if (fs.existsSync(newPath)) {
    const timestamp = Date.now();
    finalFileName = `${sanitizeFilename(paperTitle)}_${timestamp}.pdf`;
  }
  fs.renameSync(filePath, path.join(inboxDir, finalFileName));
  console.log(`[PROCESS] Renamed to: ${finalFileName}`);

  // Categorize
  console.log(`[PROCESS] Categorizing...`);
  const result = await categorizePaper(paperTitle, abstract);
  console.log(`[PROCESS] Category: ${result.category} (new: ${result.isNew})`);

  // Move to category folder
  const targetDir = path.join(papersDir, result.category);
  const targetPath = path.join(targetDir, finalFileName);
  fs.renameSync(path.join(inboxDir, finalFileName), targetPath);
  console.log(`[PROCESS] Moved to: ${result.category}/`);

  // Update summary
  try {
    await updateSummary([{ paperTitle, category: result.category, isNew: result.isNew }], []);
    console.log(`[PROCESS] Summary updated`);
  } catch (e) {
    console.log(`[PROCESS] Summary update failed: ${e.message}`);
  }

  return {
    success: true,
    paperTitle,
    category: result.category,
    isNew: result.isNew,
    filename: finalFileName
  };
}

// Update summary markdown
async function updateSummary(addedPapers, duplicates) {
  const categories = loadCategories();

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
  const newCategories = addedPapers.filter(p => p.isNew).map(p => p.category);

  let keyFindings = `## Key Findings\n\n`;
  keyFindings += `- **Total Papers in Library**: ${totalPapers}\n`;
  keyFindings += `- **Last Updated**: ${new Date().toLocaleString()}\n\n`;

  if (newCategories.length > 0) {
    keyFindings += `### Recent New Categories\n`;
    const uniqueNew = [...new Set(newCategories)];
    for (const cat of uniqueNew) {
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

  markdown += keyFindings;
  markdown += `\n`;

  if (addedPapers.length > 0) {
    markdown += `## Recently Added (${addedPapers.length})\n\n`;
    markdown += `| Category | Paper Title |\n`;
    markdown += `|----------|-------------|\n`;
    for (const { category, isNew, paperTitle } of addedPapers) {
      const newTag = isNew ? ' 🆕' : '';
      markdown += `| **${category}**${newTag} | ${paperTitle} |\n`;
    }
    markdown += `\n`;
  }

  // Current category distribution
  markdown += `## Current Category Distribution\n\n`;
  markdown += `| Category | Papers |\n`;
  markdown += `|----------|--------|\n`;
  for (const [cat, count] of sortedCategories) {
    markdown += `| ${cat} | ${count} |\n`;
  }

  // Save summary
  const summaryPath = path.join(__dirname, 'PAPERS_SUMMARY.md');
  fs.writeFileSync(summaryPath, markdown);
}

// Error handler - MUST be after all routes
app.use((err, req, res, next) => {
  console.error('[ERROR MIDDLEWARE]', err.message);
  console.error('[ERROR MIDDLEWARE] Stack:', err.stack);

  // Handle multer errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File size exceeds 50MB limit' });
  }
  if (err.message === 'Only PDF files are allowed') {
    return res.status(400).json({ error: err.message });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Internal server error'
  });
});

// 404 handler
app.use((req, res) => {
  console.log('[404] Not found:', req.method, req.url);
  res.status(404).json({ error: 'Endpoint not found' });
});

app.listen(PORT, () => {
  // Sync category folders on startup
  syncCategoryFolders();

  console.log(`\n========================================`);
  console.log(`  Paper Categorizer Web App`);
  console.log(`  http://localhost:${PORT}`);
  console.log(`========================================\n`);
});
