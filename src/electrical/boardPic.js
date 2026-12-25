// the sizes of the picture of a board (px), shared by the window (js/ui/panelView.js) and by the boards in the model (src/electrical/boards.js): a module, a row, a device, the wire ducts
export const M = 26, RH = 176, DH = 112, DUCT = 40, PAD = 16, TOP = 46, FOOT = 74;
export const picSize = (B, k = 1) => [PAD + k * (PAD + DUCT * 2 + B.rowModules * M), TOP + Math.ceil(B.rows / k) * RH + FOOT];
// a device in the picture of one column: its left edge, top edge, width
export const picCell = (e) => [PAD + DUCT + e.m * M, TOP + e.row * RH + 26, e.n * M];
