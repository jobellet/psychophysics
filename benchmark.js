const { performance } = require('perf_hooks');

const JSDOM = require('jsdom').JSDOM;
const dom = new JSDOM(`<!DOCTYPE html><body><div id="gridElement"></div></body>`);
const document = dom.window.document;

const gridElement = document.getElementById('gridElement');
for (let i = 0; i < 12; i++) {
  const cell = document.createElement('div');
  cell.className = 'letter-cell';
  cell.dataset.row = Math.floor(i / 4);
  cell.dataset.col = i % 4;
  cell.getBoundingClientRect = () => ({ left: 0, top: 0, width: 50, height: 50 });
  gridElement.appendChild(cell);
}

const letterPositions = [];

function recordLetterPositionsBaseline() {
  if (!gridElement) return;
  const cells = gridElement.querySelectorAll('.letter-cell');
  letterPositions.length = 0;
  cells.forEach(cell => {
    const rect = cell.getBoundingClientRect();
    letterPositions.push({
      row: Number(cell.dataset.row),
      col: Number(cell.dataset.col),
      x_px: rect.left + rect.width / 2,
      y_px: rect.top + rect.height / 2
    });
  });
}

const cachedCells = Array.from(gridElement.querySelectorAll('.letter-cell'));

function recordLetterPositionsOptimized() {
  if (!gridElement) return;
  letterPositions.length = 0;
  cachedCells.forEach(cell => {
    const rect = cell.getBoundingClientRect();
    letterPositions.push({
      row: Number(cell.dataset.row),
      col: Number(cell.dataset.col),
      x_px: rect.left + rect.width / 2,
      y_px: rect.top + rect.height / 2
    });
  });
}

function runBenchmark(name, fn, iterations = 100000) {
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  const end = performance.now();
  console.log(`${name}: ${end - start} ms`);
}

runBenchmark('Baseline', recordLetterPositionsBaseline);
runBenchmark('Optimized', recordLetterPositionsOptimized);
