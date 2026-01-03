import { createClient } from '@insforge/sdk';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PDFParse } from 'pdf-parse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// InsForge client
const client = createClient({
  baseUrl: 'https://4ytx4mps.us-west.insforge.app',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OC0xMjM0LTU2NzgtOTBhYi1jZGVmMTIzNDU2NzgiLCJlbWFpbCI6ImFub25AaW5zZm9yZ2UuY29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc0MDUyNTB9.hSZ7OQXF6buUf95G4lzANSm7zlcQ3l8KcGOya7EB_SI'
});

// Load categories
function loadCategories() {
  const categoriesPath = path.join(__dirname, 'categories.json');
  if (fs.existsSync(categoriesPath)) {
    return JSON.parse(fs.readFileSync(categoriesPath, 'utf8')).categories;
  }
  return ['Machine Learning', 'Computer Vision', 'Natural Language Processing'];
}

// Save categories
function saveCategories(categories) {
  fs.writeFileSync(
    path.join(__dirname, 'categories.json'),
    JSON.stringify({ categories }, null, 2)
  );
}

// Extract text from PDF
async function extractPdfText(filePath) {
  const dataBuffer = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: dataBuffer });
  const result = await parser.getText();
  return result.text.substring(0, 3000);
}

// Extract paper title from PDF text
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

    const title = completion.choices[0].message.content.trim();
    // Clean up common issues
    return title.replace(/^["']|["']$/g, '').replace(/\n/g, ' ').trim();
  } catch (e) {
    return null;
  }
}

// Ensure category folder exists
function ensureCategoryFolder(category) {
  const papersDir = path.join(__dirname, 'papers');
  const categoryDir = path.join(papersDir, category);
  if (!fs.existsSync(categoryDir)) {
    fs.mkdirSync(categoryDir, { recursive: true });
  }
}

// Sync all category folders
function syncCategoryFolders() {
  const categories = loadCategories();
  const papersDir = path.join(__dirname, 'papers');

  // Create folders for all categories
  for (const category of categories) {
    ensureCategoryFolder(category);
  }
}

// Categorize paper using AI - can create new categories
async function categorizePaper(title, abstract = '') {
  const categories = loadCategories();

  const prompt = `You are a paper categorizer. Available categories: ${categories.join(', ')}.

Paper Title: ${title}
${abstract ? `Abstract: ${abstract.substring(0, 1000)}` : ''}

CRITICAL RULES:
1. Focus on the paper's MAIN topic/research area, NOT just keywords
2. "Distributionally Robust" = statistics/optimization, NOT climate
3. "Receive Combining" = signal processing/communications, NOT climate
4. Prefer existing categories over creating new ones
5. Only create NEW category if paper truly doesn't fit any existing category

Step 1: Check if this paper fits ANY existing category above.
Step 2: If YES, respond with: EXACT:[category name]
Step 3: If NO existing category fits well, create a NEW category name (short, 1-4 words, descriptive) and respond with: NEW:[category name]

Respond ONLY in the format above. No explanation.`;

  const completion = await client.ai.chat.completions.create({
    model: 'openai/gpt-4o',
    messages: [{ role: 'user', content: prompt }],
    maxTokens: 50,
    temperature: 0
  });

  const response = completion.choices[0].message.content.trim();

  if (response.startsWith('EXACT:')) {
    return { category: response.replace('EXACT:', '').trim(), isNew: false };
  }

  if (response.startsWith('NEW:')) {
    const newCategory = response.replace('NEW:', '').trim();

    // Always create new category folder
    ensureCategoryFolder(newCategory);

    // Add to categories list
    if (!categories.includes(newCategory)) {
      categories.push(newCategory);
      saveCategories(categories);
    }

    return { category: newCategory, isNew: true };
  }

  // Fallback
  if (categories.includes(response)) {
    return { category: response, isNew: false };
  }
  return { category: 'Uncategorized', isNew: false };
}

// Get all categories
function getCategories() {
  return loadCategories();
}

// Sanitize filename from title
function sanitizeFilename(title) {
  return title
    .replace(/[^a-zA-Z0-9()\s\-_.,]/g, '')
    .replace(/\s+/g, '_')
    .substring(0, 150)
    .trim();
}

export { categorizePaper, extractPdfText, extractPaperTitle, getCategories, loadCategories, saveCategories, syncCategoryFolders, sanitizeFilename };
