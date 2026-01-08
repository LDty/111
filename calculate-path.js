const MAP_SIZE = 6;
const path = [];
const startX = 0, startY = 0;

// 起点：左下角
path.push({x: startX, y: startY});
console.log(`1. 起点: 1 point, total: ${path.length}`);

// 下边界 - 从左到右（左下角→右下角）
for (let x = 1; x < MAP_SIZE; x++) {
  path.push({x: startX + x, y: startY});
}
console.log(`2. 下边界: ${MAP_SIZE-1} points, total: ${path.length}`);

// 右边界 - 从下到上（右下角→右上角）
for (let y = MAP_SIZE - 2; y >= 0; y--) {
  path.push({x: startX + MAP_SIZE - 1, y: startY - (MAP_SIZE - 1 - y)});
}
console.log(`3. 右边界: ${MAP_SIZE-1} points, total: ${path.length}`);

// 上边界 - 从右到左（右上角→左上角）
for (let x = MAP_SIZE - 2; x >= 0; x--) {
  path.push({x: startX + x, y: startY - MAP_SIZE + 1});
}
console.log(`4. 上边界: ${MAP_SIZE-1} points, total: ${path.length}`);

// 左边界 - 从上到下（左上角→左下角），包括起点，形成闭环
for (let y = 1; y <= MAP_SIZE - 1; y++) {
  path.push({x: startX, y: startY - MAP_SIZE + 1 + y});
}
console.log(`5. 左边界: ${MAP_SIZE-1} points, total: ${path.length}`);

console.log('Total path points:', path.length);
console.log('Last index:', path.length - 1);
console.log('Path points:', path);
