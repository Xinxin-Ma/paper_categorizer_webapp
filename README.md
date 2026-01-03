# Paper Categorizer

AI-powered paper categorization system using InsForge backend. Automatically sorts academic papers into categories with PDF text extraction, title detection, and duplicate removal.

## Features

- **AI-Powered Classification** - Uses GPT-4o to categorize papers by title and abstract
- **PDF Text Extraction** - Automatically extracts text and real paper titles from PDFs
- **Automatic Renaming** - Files are renamed with actual paper titles (extracted from PDF)
- **Duplicate Detection** - MD5 hash-based duplicate detection and removal
- **Dynamic Categories** - Creates new categories when existing ones don't fit
- **Auto Folder Creation** - Category folders are created automatically
- **Drag & Drop Upload** - Upload PDFs directly via web interface
- **arXiv Integration** - Auto-converts arXiv abstract URLs to PDF URLs
- **Three Input Modes** - Upload PDF, Download from URL, Manual Entry
- **Two Modes** - Interactive web app and terminal batch processing

## Installation

```bash
npm install
```

## Modes

### Mode 1: Web App (Interactive)

Use this mode to categorize papers one at a time with a web interface.

#### Step 1: Start the web server

```bash
npm run web
```

You will see:
```
========================================
  Paper Categorizer Web App
  http://localhost:3001
========================================
```

#### Step 2: Open your browser

Go to: http://localhost:3001

#### Step 3: Choose an input method

The web app supports three ways to add papers:

**Tab 1: Upload PDF**
- Drag & drop a PDF file onto the drop zone
- Or click to browse and select a file (max 50MB)
- Automatically extracts title, categorizes, and organizes

**Tab 2: From URL**
- Paste any direct PDF URL
- arXiv abstract URLs work automatically (e.g., `https://arxiv.org/abs/1706.03762`)
- Downloads, extracts title, categorizes, and organizes

**Tab 3: Manual Entry**
- Enter the paper title (required)
- Optionally paste the abstract for better accuracy
- Categorizes without downloading PDF

#### Step 4: View results

After processing:
- **Green border** = Added to existing category
- **Orange border** = New category created
- **Red border** = Duplicate found and removed

#### Step 5: View updated categories

The bottom of the page shows all current categories, updated in real-time.

---

### Mode 2: Terminal Batch Mode

Use this mode to categorize multiple PDF files at once from the `Inbox` folder.

#### How it works

For each PDF in `Inbox/`:

1. **Checks for duplicates** - Compares MD5 hash against all categorized papers
2. **Extracts actual title** - Reads PDF content to extract real paper title
3. **Renames file** - Updates filename to match actual paper title
4. **Categorizes** - Uses AI to assign category (existing or new)
5. **Moves file** - Places paper in appropriate category folder

#### Step 1: Add PDFs to Inbox

Place your PDF files in:
```
papers/Inbox/
```

Example:
```bash
cp "my_paper.pdf" papers/Inbox/
```

#### Step 2: Run batch categorization

```bash
npm run batch
```

#### Step 3: View results

```
Found 2 papers in Inbox

Checking: test_duplicate.pdf
  Duplicate found in: Natural Language Processing/Attention_Is_All_You_Need.pdf
  Removing from Inbox...

Checking: new_paper.pdf
  Title: Attention Is All You Need
  Renamed to: Attention_Is_All_You_Need.pdf
  Category: Natural Language Processing
  Moved to: Natural Language Processing/

========================================
Processing Complete!
New papers added: 1
Duplicates removed: 1
========================================
```

#### Step 4: Check the summary

`PAPERS_SUMMARY.md` is generated with:
- Papers added with their actual titles
- Duplicates removed
- Category distribution

---

### Remove Duplicates in Existing Folders

To find and remove duplicate PDFs within category folders:

```bash
node remove-duplicates.js
```

This scans all category folders and removes duplicate files (keeping first occurrence).

---

## File Structure

```
myapp/
├── categorizer.js           # Batch mode entry point
├── server.js                # Web server
├── remove-duplicates.js     # Duplicate removal script
├── lib/
│   └── categorizer.js       # Shared categorization logic
├── public/
│   └── index.html           # Web app UI
├── categories.json          # Category definitions
├── PAPERS_SUMMARY.md        # Generated summary after each batch
└── papers/
    ├── Inbox/               # Drop PDFs here for batch mode
    ├── Machine Learning/
    ├── Computer Vision/
    └── ...                  # Auto-created category folders
```

## How AI Categorization Works

1. **Input**: Paper title extracted from PDF content
2. **PDF Analysis**: Full text extracted from PDF for better accuracy
3. **AI Analysis**: GPT-4o checks against existing categories
4. **Output**:
   - `EXACT:[category]` - Matches existing category
   - `NEW:[category]` - Creates new category
5. **Action**: Category saved to `categories.json`, folder created

## Commands

| Command | Description |
|---------|-------------|
| `npm run web` | Start web app (http://localhost:3001) |
| `npm run batch` | Process all PDFs in `papers/Inbox/` |
| `node remove-duplicates.js` | Remove duplicate PDFs from category folders |

## Configuration

Edit `categories.json` to manually add/remove categories:

```json
{
  "categories": [
    "Machine Learning",
    "Computer Vision",
    "Natural Language Processing"
  ]
}
```

## arXiv URL Support

The system automatically converts arXiv abstract URLs to PDF URLs:

| Input Type | Example | Automatically Converts To |
|------------|---------|---------------------------|
| Abstract URL | `https://arxiv.org/abs/1706.03762` | `https://arxiv.org/pdf/1706.03762.pdf` |
| PDF URL | `https://arxiv.org/pdf/1706.03762` | Downloads directly |
| PDF with extension | `https://arxiv.org/pdf/1706.03762.pdf` | Downloads directly |

## Summary Format

After each batch run, `PAPERS_SUMMARY.md` is generated:

```markdown
## Key Findings

- **Total Papers in Library**: 42
- **Last Updated**: 1/3/2026, 10:30:00 AM

### Recent New Categories
- **AI for Climate Science**

### Top Categories by Paper Count
1. **Natural Language Processing** - 16 papers
2. **Computer Vision** - 8 papers
3. **Machine Learning** - 6 papers

## Recently Added (3)

| Category | Paper Title |
|----------|-------------|
| **AI for Climate Science** 🆕 | Efficient stochastic generators... |
| **Natural Language Processing** | Attention Is All You Need |
| **Deep Learning** | Deep Interest Network... |

## Current Category Distribution

| Category | Papers |
|----------|--------|
| Natural Language Processing | 16 |
| Computer Vision | 8 |
| Machine Learning | 6 |
...
```

## Tips

- **Better accuracy**: PDF text extraction is automatic - no need to manually enter abstracts
- **File naming**: Files are auto-renamed to actual paper titles from PDF
- **Duplicates**: Automatically detected and removed using MD5 hash
- **New categories**: AI suggests descriptive category names (1-4 words)
- **Folder sync**: Categories in `categories.json` are synced to folders on server start
- **Batch workflow**: Just drop PDFs in Inbox, run `npm run batch`, everything else is automatic
- **arXiv URLs**: Use abstract URLs directly - the system handles conversion
- **Drag & drop**: Works with any PDF file up to 50MB
