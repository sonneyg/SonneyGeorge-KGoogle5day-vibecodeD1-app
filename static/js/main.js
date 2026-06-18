// Global State
let allReleases = [];
let selectedReleaseIds = new Set();
let currentFilter = 'all';
let searchQuery = '';

// DOM Elements
const refreshBtn = document.getElementById('refresh-btn');
const searchInput = document.getElementById('search-input');
const releasesList = document.getElementById('releases-list');
const selectionBar = document.getElementById('selection-bar');
const selectionCount = document.getElementById('selection-count');
const tweetSelectedBtn = document.getElementById('tweet-selected-btn');
const clearSelectionBtn = document.getElementById('clear-selection-btn');

// Stats DOM Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statAnnouncements = document.getElementById('stat-announcements');
const statIssues = document.getElementById('stat-issues');
const statOthers = document.getElementById('stat-others');
const lastUpdatedTime = document.getElementById('last-updated-time');
const lastFetchedTime = document.getElementById('last-fetched-time');

// Modal DOM Elements
const tweetModal = document.getElementById('tweet-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const cancelModalBtn = document.getElementById('cancel-modal-btn');
const composerTextarea = document.getElementById('composer-textarea');
const charCount = document.getElementById('char-count');
const previewText = document.getElementById('preview-text');
const previewAvatar = document.getElementById('preview-avatar');
const btnShareTweet = document.getElementById('btn-share-tweet');

// Toast Container
const toastContainer = document.getElementById('toast-container');

// Icon SVG map for release badges
const badgeIconMap = {
  feature: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>`,
  announcement: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 17H2a3 3 0 0 0 3-3V9a7 7 0 0 1 14 0v5a3 3 0 0 0 3 3zm-8 4h-4a2 2 0 0 0 4 0z"/></svg>`,
  issue: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/></svg>`,
  bugfix: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  deprecated: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M4.93 4.93l14.14 14.14"/></svg>`,
  update: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>`
};

/* ==========================================================================
   Helper Functions
   ========================================================================== */

function showToast(message, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let icon = '';
  if (type === 'success') {
    icon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6L9 17l-5-5"/></svg>`;
  } else if (type === 'error') {
    icon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/></svg>`;
  } else {
    icon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`;
  }

  toast.innerHTML = `
    ${icon}
    <div class="toast-message">${message}</div>
    <button class="toast-close">&times;</button>
  `;

  toastContainer.appendChild(toast);

  // Close toast on click
  toast.querySelector('.toast-close').addEventListener('click', () => {
    toast.remove();
  });

  // Auto remove toast after 4s
  setTimeout(() => {
    toast.remove();
  }, 4000);
}

function normalizeType(type) {
  const t = type.toLowerCase();
  if (t.includes('feature')) return 'feature';
  if (t.includes('announcement')) return 'announcement';
  if (t.includes('issue')) return 'issue';
  if (t.includes('bug') || t.includes('fix')) return 'bugfix';
  if (t.includes('deprecat')) return 'deprecated';
  return 'update';
}

function formatDate(isoString) {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    return date.toLocaleString();
  } catch (e) {
    return isoString;
  }
}

function highlightText(text, searchStr) {
  if (!searchStr) return text;
  // Escape regex characters
  const escapedSearch = searchStr.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
  const regex = new RegExp(`(${escapedSearch})`, 'gi');
  return text.replace(regex, '<mark class="highlight">$1</mark>');
}

/* ==========================================================================
   Data Fetching & Stats
   ========================================================================== */

async function fetchReleases(force = false) {
  // Show Loading Skeleton
  releasesList.innerHTML = `
    <div class="pulse-loader">
      <div class="pulse-card"></div>
      <div class="pulse-card"></div>
      <div class="pulse-card"></div>
    </div>
  `;

  refreshBtn.classList.add('spinning');
  refreshBtn.disabled = true;

  try {
    const response = await fetch(`/api/releases?refresh=${force}`);
    const data = await response.json();

    if (data.status === 'success') {
      allReleases = data.releases;
      
      // Update metadata timestamps
      lastUpdatedTime.textContent = formatDate(data.feed_updated_at) || 'N/A';
      lastFetchedTime.textContent = new Date(data.fetched_at || new Date()).toLocaleTimeString();
      
      calculateStats();
      renderReleases();
      
      if (force) {
        showToast('Release notes successfully refreshed!', 'success');
      }
    } else {
      showToast(data.message || 'Error loading releases', 'error');
      renderErrorState(data.message);
    }
  } catch (error) {
    console.error('Error fetching release notes:', error);
    showToast('Failed to fetch from server', 'error');
    renderErrorState('Network connection error. Check your backend status.');
  } finally {
    refreshBtn.classList.remove('spinning');
    refreshBtn.disabled = false;
  }
}

function calculateStats() {
  statTotal.textContent = allReleases.length;

  let features = 0;
  let announcements = 0;
  let issues = 0;
  let others = 0;

  allReleases.forEach(rel => {
    const normalized = normalizeType(rel.type);
    if (normalized === 'feature') features++;
    else if (normalized === 'announcement') announcements++;
    else if (normalized === 'issue') issues++;
    else others++;
  });

  statFeatures.textContent = features;
  statAnnouncements.textContent = announcements;
  statIssues.textContent = issues;
  statOthers.textContent = others;

  // Render stats badges on the filter buttons
  document.querySelector('.filter-btn[data-type="all"] .filter-badge').textContent = allReleases.length;
  document.querySelector('.filter-btn[data-type="feature"] .filter-badge').textContent = features;
  document.querySelector('.filter-btn[data-type="announcement"] .filter-badge').textContent = announcements;
  document.querySelector('.filter-btn[data-type="issue"] .filter-badge').textContent = issues;
}

/* ==========================================================================
   Rendering
   ========================================================================== */

function renderReleases() {
  releasesList.innerHTML = '';
  selectedReleaseIds.clear();
  updateSelectionBar();

  // Apply filters
  let filtered = allReleases;

  // 1. Filter by category
  if (currentFilter !== 'all') {
    filtered = filtered.filter(rel => normalizeType(rel.type) === currentFilter);
  }

  // 2. Filter by search query
  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    filtered = filtered.filter(rel => 
      rel.date.toLowerCase().includes(query) ||
      rel.type.toLowerCase().includes(query) ||
      rel.text_content.toLowerCase().includes(query)
    );
  }

  if (filtered.length === 0) {
    renderEmptyState();
    return;
  }

  filtered.forEach(release => {
    const normalizedType = normalizeType(release.type);
    const card = document.createElement('div');
    card.className = `release-card type-${normalizedType}`;
    card.dataset.id = release.id;

    // Highlight text if searching
    let displayContent = release.content;
    let displayDate = release.date;
    
    if (searchQuery) {
      // Highlight matches in the rendered content HTML safely by processing text nodes
      // (a simple highlight for UI; for robustness, we highlight the main terms)
      displayDate = highlightText(release.date, searchQuery);
    }

    const badgeIcon = badgeIconMap[normalizedType] || badgeIconMap['update'];

    card.innerHTML = `
      <div class="card-header">
        <div class="card-title-group">
          <span class="card-date">${displayDate}</span>
          <span class="badge badge-${normalizedType}">
            ${badgeIcon}
            ${release.type}
          </span>
        </div>
        <div class="card-actions-top">
          <label class="checkbox-container" title="Select to Tweet">
            <input type="checkbox" class="release-select-checkbox" data-id="${release.id}">
            <span class="checkmark"></span>
          </label>
        </div>
      </div>
      
      <div class="card-content">
        ${displayContent}
      </div>
      
      <div class="card-footer">
        <div>
          <a href="${release.link}" target="_blank" class="card-link" title="Open Google Cloud release notes page">
            Source Link &rarr;
          </a>
        </div>
        <div class="card-footer-right">
          <button class="btn-icon-only copy-link-btn" data-link="${release.link}" title="Copy Link to Clipboard">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
          </button>
          <button class="btn-tweet-inline tweet-single-btn" data-id="${release.id}">
            <svg viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            Tweet
          </button>
        </div>
      </div>
    `;

    // Attach Action Listeners inside the Card
    const checkbox = card.querySelector('.release-select-checkbox');
    checkbox.addEventListener('change', (e) => {
      handleSelectionChange(release.id, e.target.checked);
    });

    const copyBtn = card.querySelector('.copy-link-btn');
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(release.link);
      showToast('Link copied to clipboard!', 'success');
    });

    const tweetBtn = card.querySelector('.tweet-single-btn');
    tweetBtn.addEventListener('click', () => {
      openComposerForSingle(release);
    });

    releasesList.appendChild(card);
  });
}

function renderEmptyState() {
  releasesList.innerHTML = `
    <div class="state-container">
      <div class="state-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/></svg>
      </div>
      <div class="state-title">No release notes found</div>
      <div class="state-description">We couldn't find any updates matching your filters or search query. Try clearing your filters or testing other terms.</div>
      <button class="btn btn-secondary" style="width: auto;" id="clear-search-btn">Reset Search</button>
    </div>
  `;
  
  document.getElementById('clear-search-btn')?.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    renderReleases();
  });
}

function renderErrorState(errorMessage) {
  releasesList.innerHTML = `
    <div class="state-container" style="border-left: 4px solid var(--color-issue);">
      <div class="state-icon" style="color: var(--color-issue);">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01"/></svg>
      </div>
      <div class="state-title">Failed to load feed</div>
      <div class="state-description">${errorMessage || 'An error occurred while communicating with the release notes feed server.'}</div>
      <button class="btn btn-primary" style="width: auto;" id="retry-fetch-btn">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" class="spinner-icon"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
        Retry Fetch
      </button>
    </div>
  `;

  document.getElementById('retry-fetch-btn')?.addEventListener('click', () => {
    fetchReleases(true);
  });
}

/* ==========================================================================
   Multi-Selection Mechanics
   ========================================================================== */

function handleSelectionChange(id, isChecked) {
  if (isChecked) {
    selectedReleaseIds.add(id);
  } else {
    selectedReleaseIds.delete(id);
  }
  updateSelectionBar();
}

function updateSelectionBar() {
  const count = selectedReleaseIds.size;
  if (count > 0) {
    selectionCount.textContent = count;
    selectionBar.classList.add('visible');
  } else {
    selectionBar.classList.remove('visible');
  }
}

// Clear all checkboxes
function clearAllSelections() {
  document.querySelectorAll('.release-select-checkbox').forEach(cb => {
    cb.checked = false;
  });
  selectedReleaseIds.clear();
  updateSelectionBar();
  showToast('Cleared selections.', 'info');
}

/* ==========================================================================
   Tweet Composition & Custom Modal (Top Layer Dialog)
   ========================================================================== */

function truncateText(text, length) {
  if (text.length <= length) return text;
  return text.substring(0, length - 3) + '...';
}

function openComposerForSingle(release) {
  const typeText = release.type ? `[${release.type}] ` : '';
  const dateText = release.date ? `(${release.date}) ` : '';
  
  // Clean text and prepare nice template
  // Format: "Google BigQuery Update [Feature] (June 17, 2026): You can enable autonomous embedding generation..."
  const preamble = `BigQuery Update ${typeText}${dateText}- `;
  const linkText = `\nSource: ${release.link}`;
  
  // Max text space for tweet body = 280 - preamble.length - linkText.length
  const availableLength = 280 - preamble.length - linkText.length;
  const bodyText = truncateText(release.text_content, availableLength);
  
  const draftTweet = `${preamble}${bodyText}${linkText}`;
  
  openModal(draftTweet);
}

function openComposerForMultiple() {
  if (selectedReleaseIds.size === 0) return;
  
  // Gather selected releases
  const selected = allReleases.filter(r => selectedReleaseIds.has(r.id));
  
  // Format aggregate tweet:
  // "BigQuery Updates:
  // - [Feature] Autonomous embedding generation...
  // - [Announcement] Table explorer moving...
  // More: https://docs.cloud.google.com/bigquery/docs/release-notes"
  
  let tweet = `BigQuery Updates:\n`;
  const footer = `\nFeed: https://docs.cloud.google.com/bigquery/docs/release-notes`;
  
  // Add as many updates as can fit
  selected.forEach((rel, index) => {
    const itemText = `- [${rel.type}] ${rel.text_content}\n`;
    // Check if adding this fits within 280 limits
    if (tweet.length + itemText.length + footer.length <= 280) {
      tweet += itemText;
    } else if (index === 0) {
      // If even the first item doesn't fit, truncate it
      const allowed = 280 - tweet.length - footer.length - 12; // margins
      tweet += `- [${rel.type}] ${truncateText(rel.text_content, allowed)}\n`;
    }
  });
  
  tweet += footer;
  openModal(tweet);
}

function openModal(initialText) {
  composerTextarea.value = initialText;
  updateCharCount();
  
  // Set avatar initial
  previewAvatar.textContent = "BQ";
  
  // Show the native dialog
  tweetModal.showModal();
}

function closeModal() {
  tweetModal.close();
}

function updateCharCount() {
  const content = composerTextarea.value;
  const remaining = 280 - content.length;
  
  charCount.textContent = `${content.length} / 280`;
  
  // Format warning/danger classes
  charCount.classList.remove('warning', 'error');
  if (remaining < 0) {
    charCount.classList.add('error');
    btnShareTweet.disabled = true;
  } else if (remaining <= 30) {
    charCount.classList.add('warning');
    btnShareTweet.disabled = false;
  } else {
    btnShareTweet.disabled = content.trim().length === 0;
  }
  
  // Sync the Live Preview Box
  previewText.textContent = content || "What's happening in Google BigQuery...";
}

function shareOnTwitter() {
  const text = composerTextarea.value;
  if (text.length > 280 || text.trim().length === 0) {
    showToast('Tweet content exceeds limit or is empty', 'error');
    return;
  }
  
  const twitterIntentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
  window.open(twitterIntentUrl, '_blank', 'noopener,noreferrer');
  
  closeModal();
  showToast('Twitter composer intent opened!', 'success');
  
  // Clear selection bar after tweeting
  if (selectedReleaseIds.size > 0) {
    clearAllSelections();
  }
}

/* ==========================================================================
   Event Listeners
   ========================================================================== */

// Initial App Setup
document.addEventListener('DOMContentLoaded', () => {
  // Load data immediately
  fetchReleases(false);

  // Fetch Refresh Event
  refreshBtn.addEventListener('click', () => {
    fetchReleases(true);
  });

  // Search Filter Events
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderReleases();
  });

  // Category Filter buttons
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.type;
      renderReleases();
    });
  });

  // Multi Selection Action Buttons
  tweetSelectedBtn.addEventListener('click', openComposerForMultiple);
  clearSelectionBtn.addEventListener('click', clearAllSelections);

  // Composer Modal actions
  closeModalBtn.addEventListener('click', closeModal);
  cancelModalBtn.addEventListener('click', closeModal);
  composerTextarea.addEventListener('input', updateCharCount);
  btnShareTweet.addEventListener('click', shareOnTwitter);
  
  // Close modal when clicking outside (on backdrop)
  tweetModal.addEventListener('click', (e) => {
    const dialogDimensions = tweetModal.getBoundingClientRect();
    if (
      e.clientX < dialogDimensions.left ||
      e.clientX > dialogDimensions.right ||
      e.clientY < dialogDimensions.top ||
      e.clientY > dialogDimensions.bottom
    ) {
      tweetModal.close();
    }
  });
});
