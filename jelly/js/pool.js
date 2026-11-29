// 对象池：合成时不销毁物理刚体，只从世界移除后回收复用
// 严禁在游戏里 new 物理体 / Composite.remove + 丢弃 —— GC 停顿就是掉帧的元凶

const activeBlobs = new Set();

const blobPool = {
  free: {}, // level -> Blob[]

  acquire(level, x, y) {
    let arr = this.free[level];
    if (!arr) arr = this.free[level] = [];
    let blob = arr.pop();

    if (blob) {
      // 复用：清掉上一轮的状态
      blob.dead = false;
      blob.isMerging = false;
      blob.ghostFrames = 0;
      resetBlobPosition(blob, x, y);
      setGhost(blob, false);
      Composite.add(engine.world, [...blob.beads, blob.center, ...blob.constraints]);
    } else {
      blob = createBlob(level, x, y);
    }

    activeBlobs.add(blob);
    return blob;
  },

  release(blob) {
    if (blob.dead) return;
    blob.dead = true;
    blob.isMerging = false;
    blob.ghostFrames = 0;
    // 只从世界移除，不销毁，进池子等下次复用
    Composite.remove(engine.world, [...blob.beads, blob.center, ...blob.constraints]);
    let arr = this.free[blob.level];
    if (!arr) arr = this.free[blob.level] = [];
    arr.push(blob);
    activeBlobs.delete(blob);
  },
};
