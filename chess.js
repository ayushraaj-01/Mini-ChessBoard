/* ---------- Elements ---------- */
const boardEl = document.getElementById('board');
const historyEl = document.getElementById('history');
const turnIndicator = document.getElementById('turnIndicator');
const newBtn = document.getElementById('newBtn');
const undoBtn = document.getElementById('undoBtn');
const timerWhiteEl = document.getElementById('timerWhite');
const timerBlackEl = document.getElementById('timerBlack');
const capturedWhiteEl = document.getElementById('capturedWhite');
const capturedBlackEl = document.getElementById('capturedBlack');
const promoModal = document.getElementById('promoModal');
const startOverlay = document.getElementById('startOverlay');
const startBtn = document.getElementById('startBtn');

/* ---------- State ---------- */
let gameState = null;
let selected = null;
let moveHistory = [];
let stateStack = [];
let pendingPromoMove = null;

// Timer & Game State
let timerInterval = null;
let timeWhite = 600;
let timeBlack = 600;
let isGameOver = false;
let isGameStarted = false; // New flag for Start Screen

/* ---------- Audio ---------- */
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(audioCtx.destination);

  if (type === 'move') {
    osc.frequency.setValueAtTime(300, audioCtx.currentTime);
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.1);
  } else if (type === 'capture') {
    osc.frequency.setValueAtTime(150, audioCtx.currentTime);
    osc.type = 'triangle';
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
  } else if (type === 'check') {
    osc.frequency.setValueAtTime(600, audioCtx.currentTime);
    osc.type = 'sawtooth';
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.2);
  }
}

/* ---------- Game Logic ---------- */
function initGame(){
  // Sets up the board but does NOT start the timers or remove overlay
  setupBoardState();
  render();
  // Don't call updateUI yet, or call it but keep overlay visible
  updateUI();
  // Ensure overlay is visible
  startOverlay.classList.remove('hidden');
  isGameStarted = false;
  isGameOver = false;
  clearInterval(timerInterval);
}

function startGame(){
  isGameStarted = true;
  startOverlay.classList.add('hidden');
  // Start the timer loop
  if(timerInterval) clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 1000);
}

function setupBoardState(){
  const start = [
    ["r","n","b","q","k","b","n","r"],
    ["p","p","p","p","p","p","p","p"],
    ["","","","","","","",""],
    ["","","","","","","",""],
    ["","","","","","","",""],
    ["","","","","","","",""],
    ["P","P","P","P","P","P","P","P"],
    ["R","N","B","Q","K","B","N","R"]
  ];
  gameState = {
    board: start,
    turn: 'w',
    castling: {w: {K:true,Q:true}, b:{K:true,Q:true}},
    enpassant: null,
    halfmove:0, fullmove:1,
    captured: {w:[], b:[]},
    lastMove: null
  };
  timeWhite = 600;
  timeBlack = 600;
  selected = null;
  moveHistory = [];
  stateStack = [];
}

function updateTimer(){
  if(!isGameStarted || isGameOver) return;
  if(gameState.turn === 'w'){
    timeWhite--;
    if(timeWhite <= 0) endGame('Black wins on time!');
  } else {
    timeBlack--;
    if(timeBlack <= 0) endGame('White wins on time!');
  }
  updateUI(true); // true = timer update only (optional optimization, but we can just run full update)
}

function endGame(msg){
  isGameOver = true;
  clearInterval(timerInterval);
  alert(msg);
}

function formatTime(s){
  const m = Math.floor(s/60);
  const sec = s%60;
  return `${m}:${sec<10?'0':''}${sec}`;
}

/* ---------- Core Chess Helpers ---------- */
function cloneState(state){
  return {
    board: state.board.map(r=>r.slice()),
    turn: state.turn,
    castling: JSON.parse(JSON.stringify(state.castling)),
    enpassant: state.enpassant ? {...state.enpassant} : null,
    halfmove: state.halfmove,
    fullmove: state.fullmove,
    captured: {w:[...state.captured.w], b:[...state.captured.b]},
    lastMove: state.lastMove ? {...state.lastMove} : null
  };
}
function pushState(){
  stateStack.push(cloneState(gameState));
  if(stateStack.length>100) stateStack.shift();
}
function undo(){
  if(stateStack.length===0 || isGameOver || !isGameStarted) return;
  gameState = stateStack.pop();
  moveHistory.pop();
  render(); updateUI();
}
const inside = (r,c)=> r>=0 && r<8 && c>=0 && c<8;
const isWhite = p => !!p && p === p.toUpperCase();
const isBlack = p => !!p && p === p.toLowerCase();
const algebraic = (r,c) => "abcdefgh"[c] + (8-r);
const pieceSymbol = p => ({'K':'♔','Q':'♕','R':'♖','B':'♗','N':'♘','P':'♙','k':'♚','q':'♛','r':'♜','b':'♝','n':'♞','p':'♟'}[p]||'');

/* ---------- Move Generation (Condensed) ---------- */
function generateMoves(state){
  const moves = [];
  const b = state.board;
  for(let r=0;r<8;r++){
    for(let c=0;c<8;c++){
      const p = b[r][c];
      if(!p) continue;
      if(state.turn==='w' && !isWhite(p)) continue;
      if(state.turn==='b' && !isBlack(p)) continue;
      const color = isWhite(p) ? 'w' : 'b';
      const dir = color==='w' ? -1 : 1;

      if(p.toLowerCase()==='p'){
        const nr = r + dir;
        if(inside(nr,c) && b[nr][c]===''){
          if(nr===0 || nr===7) moves.push({from:{r,c},to:{r:nr,c},piece:p,capture:false,special:'promo'}); 
          else {
            moves.push({from:{r,c},to:{r:nr,c},piece:p,capture:false,special:null});
            if((r===1 && color==='b') || (r===6 && color==='w')){
              const rr = r + dir*2;
              if(b[rr][c]==='') moves.push({from:{r,c},to:{r:rr,c},piece:p,capture:false,special:'double'});
            }
          }
        }
        for(const dc of [-1,1]){
          const cc = c+dc; const rr = r + dir;
          if(inside(rr,cc)){
            if(b[rr][cc] && ((isWhite(p) && isBlack(b[rr][cc])) || (isBlack(p) && isWhite(b[rr][cc])))){
              if(rr===0 || rr===7) moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:true,special:'promo'});
              else moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:true,special:null});
            }
            if(state.enpassant && state.enpassant.r===rr && state.enpassant.c===cc){
              moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:true,special:'enpassant',epCaptured:{r:r,c:cc}});
            }
          }
        }
      }
      else if(p.toLowerCase()==='n'){
        [[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]].forEach(([dr,dc])=>{
          const rr=r+dr, cc=c+dc;
          if(inside(rr,cc)){
            const t=b[rr][cc];
            if(!t || (isWhite(p)&&isBlack(t)) || (isBlack(p)&&isWhite(t))) moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:!!t,special:null});
          }
        });
      }
      else if(['b','r','q'].includes(p.toLowerCase())){
        const dirs = [];
        if(p.toLowerCase()!=='r') dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
        if(p.toLowerCase()!=='b') dirs.push([1,0],[-1,0],[0,1],[0,-1]);
        dirs.forEach(([dr,dc])=>{
          let rr=r+dr, cc=c+dc;
          while(inside(rr,cc)){
            const t=b[rr][cc];
            if(!t){ moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:false,special:null}); }
            else {
              if((isWhite(p)&&isBlack(t))||(isBlack(p)&&isWhite(t))) moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:true,special:null});
              break;
            }
            rr+=dr; cc+=dc;
          }
        });
      }
      else if(p.toLowerCase()==='k'){
        for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
          if(dr===0&&dc===0) continue;
          const rr=r+dr, cc=c+dc;
          if(inside(rr,cc)){
             const t=b[rr][cc];
             if(!t || (isWhite(p)&&isBlack(t))||(isBlack(p)&&isWhite(t))) moves.push({from:{r,c},to:{r:rr,c:cc},piece:p,capture:!!t,special:null});
          }
        }
        if(isWhite(p) && r===7 && c===4){
          if(gameState.castling.w.K && b[7][5]==='' && b[7][6]==='' && !isSquareAttacked(gameState,7,4,'b') && !isSquareAttacked(gameState,7,5,'b') && !isSquareAttacked(gameState,7,6,'b'))
            moves.push({from:{r,c},to:{r:7,c:6},piece:p,capture:false,special:'castleK'});
          if(gameState.castling.w.Q && b[7][1]==='' && b[7][2]==='' && b[7][3]==='' && !isSquareAttacked(gameState,7,4,'b') && !isSquareAttacked(gameState,7,3,'b') && !isSquareAttacked(gameState,7,2,'b'))
            moves.push({from:{r,c},to:{r:7,c:2},piece:p,capture:false,special:'castleQ'});
        }
        if(!isWhite(p) && r===0 && c===4){
           if(gameState.castling.b.K && b[0][5]==='' && b[0][6]==='' && !isSquareAttacked(gameState,0,4,'w') && !isSquareAttacked(gameState,0,5,'w') && !isSquareAttacked(gameState,0,6,'w'))
            moves.push({from:{r,c},to:{r:0,c:6},piece:p,capture:false,special:'castleK'});
           if(gameState.castling.b.Q && b[0][1]==='' && b[0][2]==='' && b[0][3]==='' && !isSquareAttacked(gameState,0,4,'w') && !isSquareAttacked(gameState,0,3,'w') && !isSquareAttacked(gameState,0,2,'w'))
            moves.push({from:{r,c},to:{r:0,c:2},piece:p,capture:false,special:'castleQ'});
        }
      }
    }
  }
  const legal = [];
  for(const m of moves){
    const s2 = cloneState(state);
    if(m.special === 'promo') m.promoTo = m.piece.toUpperCase() === 'P' ? 'Q' : 'q';
    applyMoveToState(s2,m,true);
    if(!isKingInCheck(s2, state.turn)) legal.push(m);
  }
  return legal;
}

function isSquareAttacked(state, rr, cc, byColor){
  const b = state.board;
  const pDirs = byColor==='w' ? [[-1,-1],[-1,1]] : [[1,-1],[1,1]];
  for(const [dr,dc] of pDirs){
    const r=rr+dr,c=cc+dc;
    if(inside(r,c) && b[r][c] && (byColor==='w'?isWhite(b[r][c]):isBlack(b[r][c])) && b[r][c].toLowerCase()==='p') return true;
  }
  const nMoves = [[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]];
  for(const [dr,dc] of nMoves){
    const r=rr+dr,c=cc+dc; if(inside(r,c) && b[r][c] && (byColor==='w'?isWhite(b[r][c]):isBlack(b[r][c])) && b[r][c].toLowerCase()==='n') return true;
  }
  const diag = [[1,1],[1,-1],[-1,1],[-1,-1]];
  for(const [dr,dc] of diag){
    let r=rr+dr,c=cc+dc;
    while(inside(r,c)){
      if(b[r][c]){
        if((byColor==='w'?isWhite(b[r][c]):isBlack(b[r][c])) && ['b','q'].includes(b[r][c].toLowerCase())) return true;
        break;
      }
      r+=dr; c+=dc;
    }
  }
  const orth = [[1,0],[-1,0],[0,1],[0,-1]];
  for(const [dr,dc] of orth){
    let r=rr+dr,c=cc+dc;
    while(inside(r,c)){
      if(b[r][c]){
        if((byColor==='w'?isWhite(b[r][c]):isBlack(b[r][c])) && ['r','q'].includes(b[r][c].toLowerCase())) return true;
        break;
      }
      r+=dr; c+=dc;
    }
  }
  for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
    if(dr===0&&dc===0) continue;
    const r=rr+dr,c=cc+dc;
    if(inside(r,c) && b[r][c] && (byColor==='w'?isWhite(b[r][c]):isBlack(b[r][c])) && b[r][c].toLowerCase()==='k') return true;
  }
  return false;
}
function findKing(state,color){
  const t = color==='w'?'K':'k';
  for(let r=0;r<8;r++) for(let c=0;c<8;c++) if(state.board[r][c]===t) return {r,c};
  return null;
}
function isKingInCheck(state, color){
  const k = findKing(state, color);
  if(!k) return true; 
  return isSquareAttacked(state, k.r, k.c, color==='w'?'b':'w');
}

/* ---------- Apply Move ---------- */
function applyMoveToState(state, move, silent=false){
  const b = state.board;
  const fr = move.from.r, fc = move.from.c, tr = move.to.r, tc = move.to.c;
  const p = b[fr][fc];
  let capturedPiece = null;

  if(b[tr][tc]) capturedPiece = b[tr][tc];
  else if(move.special==='enpassant' && move.epCaptured) capturedPiece = b[move.epCaptured.r][move.epCaptured.c];

  if(capturedPiece && !silent){
    const capList = state.turn === 'w' ? state.captured.w : state.captured.b;
    capList.push(capturedPiece);
    playSound('capture');
  } else if(!silent) {
    playSound('move');
  }

  b[tr][tc] = p; b[fr][fc] = '';
  
  if(move.special==='castleK'){
    if(state.turn==='w'){ b[7][5]='R'; b[7][7]=''; } else { b[0][5]='r'; b[0][7]=''; }
  }
  if(move.special==='castleQ'){
    if(state.turn==='w'){ b[7][3]='R'; b[7][0]=''; } else { b[0][3]='r'; b[0][0]=''; }
  }
  if(move.special==='enpassant' && move.epCaptured){
    b[move.epCaptured.r][move.epCaptured.c] = '';
  }
  if(move.special==='promo' && move.promoTo){
    b[tr][tc] = move.promoTo;
  }

  if(p.toUpperCase()==='K'){
    if(state.turn==='w') state.castling.w.K = state.castling.w.Q = false;
    else state.castling.b.K = state.castling.b.Q = false;
  }
  if(p.toUpperCase()==='R'){
    if(fr===7 && fc===0) state.castling.w.Q = false;
    if(fr===7 && fc===7) state.castling.w.K = false;
    if(fr===0 && fc===0) state.castling.b.Q = false;
    if(fr===0 && fc===7) state.castling.b.K = false;
  }
  if(capturedPiece && capturedPiece.toUpperCase()==='R'){
     if(tr===7 && tc===0) state.castling.w.Q = false;
     if(tr===7 && tc===7) state.castling.w.K = false;
     if(tr===0 && tc===0) state.castling.b.Q = false;
     if(tr===0 && tc===7) state.castling.b.K = false;
  }

  state.enpassant = (move.special==='double') ? {r:(fr+tr)/2, c:fc} : null;
  if(p.toLowerCase()==='p' || capturedPiece) state.halfmove=0; else state.halfmove++;
  
  if(state.turn==='b') state.fullmove++;
  state.turn = state.turn==='w'?'b':'w';
  
  state.lastMove = {from:{r:fr,c:fc}, to:{r:tr,c:tc}};
}

/* ---------- Rendering & UI ---------- */
function render(){
  boardEl.innerHTML = '';
  const b = gameState.board;
  const lm = gameState.lastMove;

  for(let r=0;r<8;r++){
    for(let c=0;c<8;c++){
      const sq = document.createElement('div');
      sq.className = 'square ' + ((r+c)%2===0 ? 'light' : 'dark');
      sq.dataset.r = r; sq.dataset.c = c;
      if(lm && ((lm.from.r===r && lm.from.c===c) || (lm.to.r===r && lm.to.c===c))){
        sq.classList.add('last-move');
      }
      const p = b[r][c];
      if(p){
        const span = document.createElement('span');
        span.className = 'piece ' + (isWhite(p)?'white':'black');
        span.textContent = pieceSymbol(p);
        sq.appendChild(span);
      }
      sq.addEventListener('click', ()=>onSquareClick(r,c));
      boardEl.appendChild(sq);
    }
  }
}

function updateUI(timerOnly=false){
  // Timers
  timerWhiteEl.innerText = formatTime(timeWhite);
  timerBlackEl.innerText = formatTime(timeBlack);
  timerWhiteEl.classList.toggle('active', gameState.turn==='w' && isGameStarted);
  timerBlackEl.classList.toggle('active', gameState.turn==='b' && isGameStarted);
  
  if(timerOnly) return; // Optimization

  // Turn Text
  turnIndicator.textContent = gameState.turn==='w' ? "White's Turn" : "Black's Turn";

  // AUTO-ROTATE LOGIC
  // If it's Black's turn, add .flipped to board
  if(gameState.turn === 'b'){
    boardEl.classList.add('flipped');
  } else {
    boardEl.classList.remove('flipped');
  }

  // Captured
  capturedWhiteEl.innerHTML = gameState.captured.w.map(p=>`<span class="piece cap-piece black">${pieceSymbol(p)}</span>`).join('');
  capturedBlackEl.innerHTML = gameState.captured.b.map(p=>`<span class="piece cap-piece white">${pieceSymbol(p)}</span>`).join('');
  
  // History
  historyEl.innerHTML = '';
  moveHistory.forEach(m=>{
    const li = document.createElement('li'); li.textContent = m; historyEl.appendChild(li);
  });
}

function clearHighlights(){
  document.querySelectorAll('.square').forEach(s=> s.classList.remove('highlight','move-spot'));
}

/* ---------- Interaction ---------- */
function onSquareClick(r,c){
  if(isGameOver || !isGameStarted) return; // Prevent moves if game not started
  const p = gameState.board[r][c];
  
  // Selection
  if(p && ((gameState.turn==='w' && isWhite(p)) || (gameState.turn==='b' && isBlack(p)))){
    selected = {r,c};
    clearHighlights();
    const el = document.querySelector(`[data-r="${r}"][data-c="${c}"]`);
    el.classList.add('highlight');
    const legal = generateMoves(gameState).filter(m=> m.from.r===r && m.from.c===c);
    legal.forEach(m=>{
      document.querySelector(`[data-r="${m.to.r}"][data-c="${m.to.c}"]`).classList.add('move-spot');
    });
    return;
  }

  // Move
  if(selected){
    const legal = generateMoves(gameState).filter(m=> m.from.r===selected.r && m.from.c===selected.c && m.to.r===r && m.to.c===c);
    if(legal.length>0){
      let move = legal[0];
      if(move.special === 'promo'){
        pendingPromoMove = move;
        promoModal.classList.remove('hidden');
        return;
      }
      executeMove(move);
    }
  }
}

function executeMove(move){
  pushState();
  applyMoveToState(gameState, move);
  
  const moveText = `${pieceSymbol(move.piece)}${algebraic(move.from.r,move.from.c)}→${algebraic(move.to.r,move.to.c)}`;
  moveHistory.push(moveText);
  
  selected = null;
  clearHighlights();
  render();
  updateUI();
  
  if(isKingInCheck(gameState, gameState.turn)){
    playSound('check');
    const legal = generateMoves(gameState);
    if(legal.length===0){
      isGameOver=true;
      clearInterval(timerInterval);
      setTimeout(()=>alert("Checkmate! " + (gameState.turn==='w'?'Black':'White') + " wins!"),100);
    }
  }
}

document.querySelectorAll('.promo-options button').forEach(btn => {
  btn.addEventListener('click', (e) => {
    if(!pendingPromoMove) return;
    const type = e.target.dataset.type;
    const promoPiece = gameState.turn === 'w' ? type.toUpperCase() : type.toLowerCase();
    pendingPromoMove.promoTo = promoPiece;
    promoModal.classList.add('hidden');
    executeMove(pendingPromoMove);
    pendingPromoMove = null;
  });
});

/* ---------- Button Listeners ---------- */
newBtn.addEventListener('click', initGame); // Reset to start screen
undoBtn.addEventListener('click', undo);
startBtn.addEventListener('click', startGame);

// Init
initGame();