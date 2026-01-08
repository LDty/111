import React, { useRef, useEffect, useState } from 'react'
import { Button, Progress, Space, Card } from 'antd'

const TOTAL_TIME = 600 // 10分钟，单位秒
const TOTAL_LAPS = 10 // 总共需要跑10圈
const MAP_SIZE = 6 // 6*6地图
const BUILDING_GRID_SIZE = 4 // 中间4*4建筑区域
const GRID_CELL_SIZE = 50 // 每个格子大小，适配手机屏幕
const MAP_PADDING = 20 // 地图四周的边距，防止UI超出画布
const BUILDING_PROGRESS_MAX = 100 // 建筑进度条最大值
const ENEMY_SPAWN_INTERVAL = 5000 // 敌人召唤间隔，5秒

// 时间系数数组，每30秒进入下一个系数
const TIME_COEFFICIENTS = [
  1, 1.4, 1.82, 2.37, 3.08, 3.84, 4.81, 5.77, 6.92, 8.30, 9.97, 11.46, 13.18, 15.16, 17.43, 20, 22.5, 25.4, 28.5, 32, 36, 40.6, 45.7, 51.4, 57.8, 65.0, 78, 93, 112, 134, 161, 198, 243, 297, 364, 446, 547, 670, 820, 1000, 1232, 1510, 1850, 2265, 2775, 3400, 4164, 5101, 6249, 7656, 9379
]

// 英雄经验值上限数组，索引0对应1级，索引n对应n+1级
const HERO_EXP_CAP = [
  10,      // 1级
  30,      // 2级
  60,      // 3级
  100,     // 4级
  160,     // 5级
  260,     // 6级
  420,     // 7级
  680,     // 8级
  1200,    // 9级
  2000,    // 10级
  4000,    // 11级
  8000,    // 12级
  16000,   // 13级
  30000,   // 14级
  60000,   // 15级
  120000,  // 16级
  250000,  // 17级
  500000,  // 18级
  1000000, // 19级
  2000000, // 20级
  40006000, // 21级
  8000000, // 22级
  16000000, // 23级
  32000000, // 24级
  64000000  // 25级
]

// 游戏实体类
class Entity {
  constructor(x, y, type, direction = 0, level = 1, radius = 12, timeCoefficient = 1) {
    this.x = x
    this.y = y
    this.type = type
    this.direction = direction // 0: 右, 1: 下, 2: 左, 3: 上
    this.speed = 1.5
    this.patrolSpeed = 0.5 // 巡逻速度
    this.chaseSpeed = 0.5 // 追击速度与巡逻速度一致
    this.radius = radius // 尺寸，默认12，龙是普通敌人的1.5倍
    // 出生点和巡逻范围
    this.spawnX = x
    this.spawnY = y
    // 巡逻范围严格限制在出生点方块内，并缩小20%
    this.spawnGridX = Math.floor(x / GRID_CELL_SIZE)
    this.spawnGridY = Math.floor(y / GRID_CELL_SIZE)
    // 缩小到65%的巡逻区域边界
    this.patrolBoundary = GRID_CELL_SIZE * 0.325 // 中心到边界的距离为原大小的32.5%（总大小为65%）
    // 状态
    this.isChasing = false
    this.chaseDistance = GRID_CELL_SIZE // 追击距离为一个方块
    
    // 打飞效果相关属性
    this.isFlying = false // 是否处于被打飞状态
    this.flyVelocityX = 0 // 打飞时的水平速度
    this.flyVelocityY = 0 // 打飞时的垂直速度
    this.flyGravity = 0.2 // 打飞时的重力加速度
    this.flyDuration = 0 // 打飞效果的持续时间
    
    // 等级
    this.level = level
    
    // 生命和经验值
    if (type === 'player') {
      this.health = 100 // 主角默认生命值100
      this.maxHealth = 100
      this.attack = 10 // 主角默认攻击力10
      this.exp = 0 // 主角默认经验值0
      // 经验上限：根据等级从数组获取，26级及以上固定为100000000
      this.maxExp = level <= HERO_EXP_CAP.length ? HERO_EXP_CAP[level - 1] : 100000000
    } else {
      if (type === 'dragon') {
        // 龙是精英怪，生命和攻击都是等级*10*时间系数
        const baseValue = level * 10 * timeCoefficient
        this.health = Math.round(baseValue) // 龙生命值为等级*10*时间系数
        this.maxHealth = Math.round(baseValue) // 龙最大生命值为等级*10*时间系数
        this.expReward = level * 10 // 击败龙获得经验为等级*10
      } else if (type === 'hamster') {
        // 仓鼠敌人：固定经验值5点
        const baseValue = level * 5 * timeCoefficient
        this.health = Math.round(baseValue) // 仓鼠生命值为等级*5*时间系数
        this.maxHealth = Math.round(baseValue) // 仓鼠最大生命值为等级*5*时间系数
        this.expReward = 5 // 击败仓鼠固定获得经验为5点
      } else {
        // 普通敌人生命值和攻击为等级*5*时间系数
        const baseValue = level * 5 * timeCoefficient
        this.health = Math.round(baseValue) // 普通敌人生命值为等级*5*时间系数
        this.maxHealth = Math.round(baseValue) // 普通敌人最大生命值为等级*5*时间系数
        this.expReward = level * 5 // 击败普通敌人获得经验为等级*5
      }
    }
  }
}

// 建筑类
class Building {
  constructor(gridX, gridY, type, level = 1) {
    // 计算建筑在地图中的中心坐标（相对于地图，不包括边距）
    const offset = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
    this.x = GRID_CELL_SIZE / 2 + (gridX + offset) * GRID_CELL_SIZE
    this.y = GRID_CELL_SIZE / 2 + (gridY + offset) * GRID_CELL_SIZE
    this.gridX = gridX // 建筑在建筑网格中的X坐标
    this.gridY = gridY // 建筑在建筑网格中的Y坐标
    this.type = type
    this.progress = 0
    this.maxProgress = BUILDING_PROGRESS_MAX
    this.spawnTimer = 0
    this.level = level // 建筑等级
  }
  update(deltaTime) {
    // 根据时间增量更新进度，应用游戏速度，确保5秒召唤一次敌人
    this.spawnTimer += deltaTime
    if (this.spawnTimer >= ENEMY_SPAWN_INTERVAL) {
      this.spawnTimer = 0
      return true // 生成敌人
    }
    // 更新显示进度
    this.progress = (this.spawnTimer / ENEMY_SPAWN_INTERVAL) * this.maxProgress
    return false
  }
}

// 跑道路径点 - 逆时针方向，起点在左下角
const getRunwayPath = () => {
  const path = []
  const startX = GRID_CELL_SIZE / 2
  const startY = GRID_CELL_SIZE / 2 + (MAP_SIZE - 1) * GRID_CELL_SIZE
  
  // 起点：左下角
  path.push({ x: startX, y: startY })
  
  // 下边界 - 从左到右（左下角→右下角）
  for (let x = 1; x < MAP_SIZE; x++) {
    path.push({ x: startX + x * GRID_CELL_SIZE, y: startY })
  }
  // 右边界 - 从下到上（右下角→右上角）
  for (let y = MAP_SIZE - 2; y >= 0; y--) {
    path.push({ x: startX + (MAP_SIZE - 1) * GRID_CELL_SIZE, y: startY - (MAP_SIZE - 1 - y) * GRID_CELL_SIZE })
  }
  // 上边界 - 从右到左（右上角→左上角）
  for (let x = MAP_SIZE - 2; x >= 0; x--) {
    path.push({ x: startX + x * GRID_CELL_SIZE, y: GRID_CELL_SIZE / 2 })
  }
  // 左边界 - 从上到下（左上角→左下角），包括起点，形成闭环
  for (let y = 1; y <= MAP_SIZE - 1; y++) {
    path.push({ x: startX, y: GRID_CELL_SIZE / 2 + y * GRID_CELL_SIZE })
  }
  
  return path
}

function Game() {
  const canvasRef = useRef(null)
  const enemyProgressCanvasRef = useRef(null)
  const animationRef = useRef(null)
  const lastTimeRef = useRef(0)
  // 用于跟踪游戏资源，避免重复创建
  const gameResourcesRef = useRef({
    isGameLoopRunning: false,
    timer: null,
    hamsterSpawnTimer: null
  })
  const gameStateRef = useRef({
    player: null,
    buildings: [],
    enemies: [],
    laps: 0,
    timeLeft: TOTAL_TIME,
    path: getRunwayPath(),
    playerPathIndex: 0,
    gold: 100,
    enemyCount: 0,
    maxEnemyCount: 100,
    isGameOver: false,
    hasBossSpawned: false,
    isPaused: false,
    gameSpeed: 1
  })

  // 计算时间系数：游戏每30秒进入下一个系数，0~30秒内线性插值
  const getTimeCoefficient = () => {
    const elapsedSeconds = TOTAL_TIME - gameStateRef.current.timeLeft
    const coefficientIndex = Math.floor(elapsedSeconds / 30)
    const secondsInInterval = elapsedSeconds % 30
    const progressInInterval = secondsInInterval / 30 // 0到1之间，表示当前区间内的进度
    
    if (coefficientIndex < TIME_COEFFICIENTS.length - 1) {
      // 在数组范围内，进行线性插值
      const currentCoefficient = TIME_COEFFICIENTS[coefficientIndex]
      const nextCoefficient = TIME_COEFFICIENTS[coefficientIndex + 1]
      return currentCoefficient + (nextCoefficient - currentCoefficient) * progressInInterval
    } else if (coefficientIndex === TIME_COEFFICIENTS.length - 1) {
      // 在最后一个数组元素区间，与下一个区间（乘以1.225）进行插值
      const currentCoefficient = TIME_COEFFICIENTS[coefficientIndex]
      const nextCoefficient = currentCoefficient * 1.225
      return currentCoefficient + (nextCoefficient - currentCoefficient) * progressInInterval
    } else {
      // 超过数组范围，计算当前区间的基准系数和下一个区间系数
      const intervalsAfterLast = coefficientIndex - (TIME_COEFFICIENTS.length - 1)
      const baseCoefficient = TIME_COEFFICIENTS[TIME_COEFFICIENTS.length - 1] * Math.pow(1.225, intervalsAfterLast)
      const nextCoefficient = baseCoefficient * 1.225
      return baseCoefficient + (nextCoefficient - baseCoefficient) * progressInInterval
    }
  }
  
  // 游戏控制状态
  const [isPaused, setIsPaused] = useState(false) // 游戏暂停状态
  const [gameSpeed, setGameSpeed] = useState(1) // 游戏速度，1倍或2倍
  
  // 拖动相关状态
  const [draggingInfo, setDraggingInfo] = useState({
    isDragging: false,
    building: null,
    startGrid: { i: -1, j: -1 },
    offsetX: 0,
    offsetY: 0
  })
  const [gameState, setGameState] = useState({
    laps: 0,
    timeLeft: TOTAL_TIME,
    gold: 100,
    enemyCount: 0
  })
  // 提示信息状态
  const [tooltip, setTooltip] = useState({
    visible: false,
    message: ''
  })
  // 高亮格子状态
  const [highlightedGrid, setHighlightedGrid] = useState({ i: -1, j: -1 })
  // 使用ref确保render函数能访问到最新的highlightedGrid值
  const highlightedGridRef = useRef(highlightedGrid)
  // 主角属性弹窗状态
  const [playerStatsVisible, setPlayerStatsVisible] = useState(false)
  
  // 拖动目标高亮状态 - type: 'green'或'red'，表示可以或不可以合成
  const [dragTargetHighlight, setDragTargetHighlight] = useState({ i: -1, j: -1, type: 'green' })
  // 使用ref确保render函数能访问到最新的dragTargetHighlight值
  const dragTargetHighlightRef = useRef(dragTargetHighlight)
  
  // 升级选择状态
  const [upgradeChoiceVisible, setUpgradeChoiceVisible] = useState(false)
  // 主角额外恢复速度（初始为0，升级时获得）
  const [extraRegeneration, setExtraRegeneration] = useState(0)
  
  // 当highlightedGrid状态变化时，更新ref
  useEffect(() => {
    highlightedGridRef.current = highlightedGrid
  }, [highlightedGrid])
  
  // 当dragTargetHighlight状态变化时，更新ref
  useEffect(() => {
    dragTargetHighlightRef.current = dragTargetHighlight
  }, [dragTargetHighlight])

  // 独立的useEffect来管理倒计时
  useEffect(() => {
    // 启动计时器
    gameResourcesRef.current.timer = setInterval(() => {
      // 只有游戏未暂停且未结束时才更新时间
      if (!gameStateRef.current.isPaused && !gameStateRef.current.isGameOver) {
        gameStateRef.current.timeLeft--
        updateGameState()
        
        // 检查是否需要生成boss
        if (!gameStateRef.current.hasBossSpawned) {
          if (gameStateRef.current.timeLeft <= 0 || gameStateRef.current.laps >= TOTAL_LAPS) {
            spawnBoss()
          }
        }
        
        if (gameStateRef.current.timeLeft <= 0) {
          if (gameResourcesRef.current.timer) {
            clearInterval(gameResourcesRef.current.timer)
            gameResourcesRef.current.timer = null
          }
        }
      }
    }, 1000)
    
    return () => {
      if (gameResourcesRef.current.timer) {
        clearInterval(gameResourcesRef.current.timer)
        gameResourcesRef.current.timer = null
      }
    }
  }, [])

  // 主角生命值恢复逻辑，基础恢复5点/秒，加上额外恢复量
  useEffect(() => {
    // 启动计时器
    const healTimer = setInterval(() => {
      // 只有游戏未暂停、未结束且主角存在时才恢复生命值
      if (!gameStateRef.current.isPaused && !gameStateRef.current.isGameOver && gameStateRef.current.player) {
        const player = gameStateRef.current.player
        const gameSpeed = gameStateRef.current.gameSpeed
        // 基础恢复5点/秒，加上额外恢复量，再乘以游戏速度
        const baseHeal = 5
        const healAmount = (baseHeal + extraRegeneration) * gameSpeed
        if (player.health < player.maxHealth) {
          player.health = Math.min(player.maxHealth, player.health + healAmount)
        }
      }
    }, 1000)
    
    return () => {
      clearInterval(healTimer)
    }
  }, [extraRegeneration])

  // 初始化游戏
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    
    // 初始化游戏状态（只做一次）
    if (!gameStateRef.current.player) {
      // 初始化建筑网格
      for (let i = 0; i < BUILDING_GRID_SIZE; i++) {
        gameStateRef.current.buildings[i] = []
        for (let j = 0; j < BUILDING_GRID_SIZE; j++) {
          gameStateRef.current.buildings[i][j] = null
        }
      }
      
      // 初始化特效数组
      if (!gameStateRef.current.effects) {
        gameStateRef.current.effects = []
      }
      
      // 初始化主角
      const path = gameStateRef.current.path
      gameStateRef.current.player = new Entity(
        path[0].x,
        path[0].y,
        'player'
      )
      
      // 初始化敌人数量进度条
      drawEnemyProgressBar()
    }
    
    // 初始化🐹敌人 - 初始出现在外圈的3个不同方块中（只做一次）
    if (gameStateRef.current.enemies.length === 0) {
      // 初始化🐹敌人 - 初始出现在外圈的3个不同方块中
      const spawnHamster = (type, x, y) => {
        if (gameStateRef.current.enemies.length < gameStateRef.current.maxEnemyCount) {
          gameStateRef.current.enemies.push(new Entity(
            x,
            y,
            type,
            Math.floor(Math.random() * 4),
            1,
            12,
            getTimeCoefficient()
          ))
          gameStateRef.current.enemyCount++
          updateGameState()
        }
      }
      
      // 获取外圈跑道的路径点
      const runwayPath = getRunwayPath()
      
      // 初始生成3个🐹在指定位置
      // 1. 右上角的方块 (x=5, y=0)
      const topRightX = GRID_CELL_SIZE / 2 + 5 * GRID_CELL_SIZE
      const topRightY = GRID_CELL_SIZE / 2
      spawnHamster('hamster', topRightX, topRightY)
      
      // 2. 右下角的方块 (x=5, y=5)
      const bottomRightX = GRID_CELL_SIZE / 2 + 5 * GRID_CELL_SIZE
      const bottomRightY = GRID_CELL_SIZE / 2 + 5 * GRID_CELL_SIZE
      spawnHamster('hamster', bottomRightX, bottomRightY)
      
      // 3. 左上角的方块 (x=0, y=0)
      const topLeftX = GRID_CELL_SIZE / 2
      const topLeftY = GRID_CELL_SIZE / 2
      spawnHamster('hamster', topLeftX, topLeftY)
    }
    
    // 定义老鼠生成函数
    const startHamsterSpawnTimer = () => {
      // 如果计时器已经存在，先清除
      if (gameResourcesRef.current.hamsterSpawnTimer) {
        clearInterval(gameResourcesRef.current.hamsterSpawnTimer)
      }
      
      const runwayPath = getRunwayPath()
      const spawnHamster = (type, x, y) => {
        if (gameStateRef.current.enemies.length < gameStateRef.current.maxEnemyCount) {
          gameStateRef.current.enemies.push(new Entity(
            x,
            y,
            type,
            Math.floor(Math.random() * 4),
            1,
            12,
            getTimeCoefficient()
          ))
          gameStateRef.current.enemyCount++
          updateGameState()
        }
      }
      
      // 启动计时器
      gameResourcesRef.current.hamsterSpawnTimer = setInterval(() => {
        if (gameStateRef.current.enemies.length < gameStateRef.current.maxEnemyCount && gameStateRef.current.player) {
          const player = gameStateRef.current.player
          const playerGridX = Math.floor(player.x / GRID_CELL_SIZE)
          const playerGridY = Math.floor(player.y / GRID_CELL_SIZE)
          
          // 收集所有距离主角3个方块以外的外圈跑道点
          const validPoints = runwayPath.filter(point => {
            const pointGridX = Math.floor(point.x / GRID_CELL_SIZE)
            const pointGridY = Math.floor(point.y / GRID_CELL_SIZE)
            const gridDistance = Math.max(Math.abs(pointGridX - playerGridX), Math.abs(pointGridY - playerGridY))
            return gridDistance > 3
          })
          
          if (validPoints.length > 0) {
            // 随机选择一个有效点
            const randomPoint = validPoints[Math.floor(Math.random() * validPoints.length)]
            spawnHamster('hamster', randomPoint.x, randomPoint.y)
          }
        }
      }, ENEMY_SPAWN_INTERVAL)
      
      console.log('Hamster spawn timer started!') // 添加日志，方便调试
    }
    
    // 启动老鼠生成计时器
    startHamsterSpawnTimer()
    
    // 启动游戏循环（只做一次）
    if (!gameResourcesRef.current.isGameLoopRunning) {
      gameResourcesRef.current.isGameLoopRunning = true
      gameLoop()
    }
    
    // 启动计时器 - 使用独立的useEffect来管理，避免与其他逻辑冲突
    
    
    // 清理函数
    return () => {
      // 注意：在React严格模式下，cleanup会被调用两次
      // 为了避免游戏循环被意外终止，我们不在这里取消动画帧
      // 而是让游戏循环自然结束
      
      // 只在组件真正卸载时清理计时器资源
      // 使用setTimeout来确保只在最后一次cleanup时执行
      const cleanupTimeout = setTimeout(() => {
        // 清理🐹生成计时器
        if (gameResourcesRef.current.hamsterSpawnTimer) {
          clearInterval(gameResourcesRef.current.hamsterSpawnTimer)
          gameResourcesRef.current.hamsterSpawnTimer = null
        }
        // 清理主计时器
        if (gameResourcesRef.current.timer) {
          clearInterval(gameResourcesRef.current.timer)
          gameResourcesRef.current.timer = null
        }
        // 重置游戏循环状态
        gameResourcesRef.current.isGameLoopRunning = false
      }, 0)
      
      return () => clearTimeout(cleanupTimeout)
    }
  }, [])

  // 生成敌人 - 在距离召唤它的建筑物最近的外圈赛道位置出现
  const spawnEnemy = (type, buildingPos, buildingLevel) => {
    const path = gameStateRef.current.path
    
    // 计算每个路径点到召唤建筑物的距离
    const distances = path.map((point, index) => {
      const dx = point.x - buildingPos.x
      const dy = point.y - buildingPos.y
      const distance = Math.sqrt(dx * dx + dy * dy)
      return { index, distance, point }
    })
    
    // 找到最近的距离
    const minDistance = Math.min(...distances.map(d => d.distance))
    
    // 找到所有距离最近的路径点
    const closestPoints = distances.filter(d => d.distance === minDistance)
    
    // 随机选择一个最近的路径点
    const randomIndex = Math.floor(Math.random() * closestPoints.length)
    const selectedPoint = closestPoints[randomIndex].point
    
    if (gameStateRef.current.enemies.length < gameStateRef.current.maxEnemyCount) {
      gameStateRef.current.enemies.push(new Entity(
        selectedPoint.x,
        selectedPoint.y,
        type,
        Math.floor(Math.random() * 4),
        buildingLevel, // 敌人等级与生成它的建筑物等级相同
        12,
        getTimeCoefficient()
      ))
      gameStateRef.current.enemyCount++
      updateGameState()
    }
  }

  // 生成boss
  const spawnBoss = () => {
    gameStateRef.current.hasBossSpawned = true
    // Boss生成逻辑将在后续实现
  }

  // 绘制敌人数量进度条
  const drawEnemyProgressBar = () => {
    const canvas = enemyProgressCanvasRef.current
    if (!canvas) return
    
    const ctx = canvas.getContext('2d')
    const width = canvas.width
    const height = canvas.height
    
    // 清空画布
    ctx.clearRect(0, 0, width, height)
    
    // 绘制进度条背景
    ctx.fillStyle = '#e0e0e0'
    ctx.fillRect(0, 0, width, height)
    
    // 绘制进度条进度
    const gameState = gameStateRef.current
    const enemyCountPercent = (gameState.enemyCount / gameState.maxEnemyCount) * 100
    ctx.fillStyle = '#ff4d4f' // 红色，与建筑进度条区分
    ctx.fillRect(
      0,
      0,
      (width * enemyCountPercent) / 100,
      height
    )
  }
  
  // 更新游戏状态
  const updateGameState = () => {
    setGameState({
      laps: gameStateRef.current.laps,
      timeLeft: gameStateRef.current.timeLeft,
      gold: gameStateRef.current.gold,
      enemyCount: gameStateRef.current.enemyCount
    })
    
    // 更新敌人数量进度条
    drawEnemyProgressBar()
  }

  // 召唤建筑 - 随机选择空位置
  const summonBuilding = () => {
    const cost = 20
    
    // 收集所有空位置
    const emptyPositions = []
    for (let i = 0; i < BUILDING_GRID_SIZE; i++) {
      for (let j = 0; j < BUILDING_GRID_SIZE; j++) {
        if (!gameStateRef.current.buildings[i][j]) {
          emptyPositions.push({ i, j })
        }
      }
    }
    
    // 检查是否有空位置
    if (emptyPositions.length === 0) {
      // 建筑格子已满，显示提示
      showTooltip('建筑格子已满，请先合成！')
      return
    }
    
    // 检查金币是否足够
    if (gameStateRef.current.gold >= cost) {
      gameStateRef.current.gold -= cost
      
      // 随机选择一个空位置
      const randomPosition = emptyPositions[Math.floor(Math.random() * emptyPositions.length)]
      const { i, j } = randomPosition
      
      const offsetX = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
      const offsetY = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
      
      const buildingTypes = ['tiger', 'bear', 'duck', 'lizard']
        const randomType = buildingTypes[Math.floor(Math.random() * buildingTypes.length)]
      
      gameStateRef.current.buildings[i][j] = new Building(
        j, // gridX
        i, // gridY
        randomType
      )
      
      updateGameState()
    } else {
      // 金币不足，显示提示
      showTooltip('金币不足！')
    }
  }

  // 强化建筑 - 提升建筑等级
  const upgradeBuilding = () => {
    const cost = 20
    if (gameStateRef.current.gold >= cost) {
      gameStateRef.current.gold -= cost
      
      // 随机选择一个已有的建筑进行强化
      const existingBuildings = []
      for (let i = 0; i < BUILDING_GRID_SIZE; i++) {
        for (let j = 0; j < BUILDING_GRID_SIZE; j++) {
          if (gameStateRef.current.buildings[i][j]) {
            existingBuildings.push({ i, j, building: gameStateRef.current.buildings[i][j] })
          }
        }
      }
      
      if (existingBuildings.length > 0) {
        const randomBuilding = existingBuildings[Math.floor(Math.random() * existingBuildings.length)]
        randomBuilding.building.level += 1 // 提升等级
        updateGameState()
      }
    } else {
      // 金币不足，显示提示
      showTooltip('金币不足！')
    }
  }

  // 绘制实体 - 使用emoji
  const drawEntity = (ctx, entity) => {
    ctx.save()
    ctx.translate(entity.x, entity.y)
    
    // 绘制生命值和经验值进度条
    const barWidth = entity.radius * 2.5
    const barHeight = 4
    const barSpacing = 2
    
    // 计算进度条整体高度和垂直中心位置
    let totalBarHeight = barHeight
    if (entity.type === 'player') {
      totalBarHeight = barHeight * 2 + barSpacing
    }
    
    // 计算垂直中心位置
    const barCenterY = -entity.radius - 10 - totalBarHeight / 2 + barHeight / 2
    
    // 绘制等级 - 居中显示在生命和经验的左侧，向下移动2个像素
    ctx.font = `${10}px Arial`
    ctx.fillStyle = '#000000'
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${entity.level}`, -barWidth / 2 - 5, barCenterY + 2)
    
    // 绘制生命值进度条
    ctx.fillStyle = '#888888' // 深灰色背景，与地图背景有明显区别
    ctx.fillRect(-barWidth / 2, -entity.radius - 10, barWidth, barHeight)
    
    // 根据实体类型设置不同的生命值颜色：龙用红色，其他用绿色
    ctx.fillStyle = entity.type === 'dragon' ? '#ff4d4f' : '#52c41a'
    const healthPercent = (entity.health / entity.maxHealth) * 100
    ctx.fillRect(
      -barWidth / 2,
      -entity.radius - 10,
      (barWidth * healthPercent) / 100,
      barHeight
    )
    
    // 如果是主角，还需要绘制经验值进度条
    if (entity.type === 'player') {
      ctx.fillStyle = '#888888' // 深灰色背景，与地图背景有明显区别
      ctx.fillRect(-barWidth / 2, -entity.radius - 10 - barHeight - barSpacing, barWidth, barHeight)
      
      ctx.fillStyle = '#1890ff' // 蓝色经验值
      const expPercent = (entity.exp / entity.maxExp) * 100
      ctx.fillRect(
        -barWidth / 2,
        -entity.radius - 10 - barHeight - barSpacing,
        (barWidth * expPercent) / 100,
        barHeight
      )
    }
    
    // 设置字体大小
    ctx.font = `${entity.radius * 2}px Arial`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    
    // 根据类型绘制不同的emoji
      let emoji = '❓'
      switch (entity.type) {
        case 'player':
          emoji = '🐼' // 主角是熊猫
          break
        case 'tiger':
          emoji = '🐯' // 老虎
          break
        case 'bear':
          emoji = '🐻' // 熊
          break
        case 'dragon':
          emoji = '🐉' // 龙
          break
        case 'duck':
          emoji = '🦆' // 鸭子
          break
        case 'lizard':
          emoji = '🦎' // 蜥蜴
          break
        case 'hamster':
          emoji = '🐹' // 仓鼠
          break
        default:
          emoji = '❓' // 默认
      }
    
    // 绘制emoji
    ctx.fillText(emoji, 0, 0)
    
    ctx.restore()
  }

  // 绘制建筑 - 使用emoji
  const drawBuilding = (ctx, building, gridX, gridY) => {
    const offsetX = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
    const offsetY = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
    
    const x = gridX + offsetX
    const y = gridY + offsetY
    
    // 绘制高亮格子效果
    if (highlightedGridRef.current.i === gridY && highlightedGridRef.current.j === gridX) {
      ctx.fillStyle = 'rgba(82, 196, 26, 0.7)'
      ctx.fillRect(
        x * GRID_CELL_SIZE,
        y * GRID_CELL_SIZE,
        GRID_CELL_SIZE,
        GRID_CELL_SIZE
      )
    }
    
    // 绘制拖动目标高亮效果（在建筑下方）
    if (dragTargetHighlightRef.current.i === gridY && dragTargetHighlightRef.current.j === gridX) {
      // 根据是否可以合成设置不同的颜色
      const color = dragTargetHighlightRef.current.type === 'green' ? 'rgba(82, 196, 26, 0.7)' : 'rgba(255, 77, 79, 0.7)'
      ctx.fillStyle = color
      ctx.fillRect(
        x * GRID_CELL_SIZE,
        y * GRID_CELL_SIZE,
        GRID_CELL_SIZE,
        GRID_CELL_SIZE
      )
    }
    
    // 绘制建筑格子
    ctx.strokeStyle = '#cccccc'
    ctx.strokeRect(
      x * GRID_CELL_SIZE,
      y * GRID_CELL_SIZE,
      GRID_CELL_SIZE,
      GRID_CELL_SIZE
    )
    
    // 绘制建筑
    if (building) {
      // 使用与实体相同的emoji绘制建筑
      ctx.save()
      ctx.translate(building.x, building.y)
      
      // 设置字体大小
      ctx.font = `${12 * 2}px Arial` // 使用12px半径的大小（缩小20%）
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      
      // 根据类型绘制不同的emoji
      let emoji = '❓'
      switch (building.type) {
        case 'tiger':
          emoji = '🐯' // 老虎
          break
        case 'bear':
          emoji = '🐻' // 熊
          break
        case 'dragon':
          emoji = '🐉' // 龙
          break
        case 'duck':
          emoji = '🦆' // 鸭子
          break
        case 'lizard':
          emoji = '🦎' // 蜥蜴
          break
        default:
          emoji = '❓' // 默认
      }
      
      // 绘制emoji
      ctx.fillText(emoji, 0, 0)
      
      ctx.restore()
      
      // 绘制建筑等级 - 右上角，黑字显示
      const levelSize = 14
      const levelX = x * GRID_CELL_SIZE + GRID_CELL_SIZE - levelSize - 2
      const levelY = y * GRID_CELL_SIZE + levelSize
      
      // 直接绘制等级文字，无背景
      ctx.fillStyle = '#000000'
      ctx.font = `${levelSize}px Arial`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      ctx.fillText(building.level, x * GRID_CELL_SIZE + GRID_CELL_SIZE - 2, y * GRID_CELL_SIZE + 2)
      
      // 绘制进度条
      ctx.fillStyle = '#e0e0e0'
      ctx.fillRect(
        x * GRID_CELL_SIZE + 5,
        y * GRID_CELL_SIZE + GRID_CELL_SIZE - 15,
        GRID_CELL_SIZE - 10,
        10
      )
      ctx.fillStyle = '#52c41a'
      ctx.fillRect(
        x * GRID_CELL_SIZE + 5,
        y * GRID_CELL_SIZE + GRID_CELL_SIZE - 15,
        (GRID_CELL_SIZE - 10) * (building.progress / building.maxProgress),
        10
      )
    }
  }

  // 重新实现建筑拖动合成逻辑
  // 拖动相关状态
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 })
  
  // 重新设计拖动开始逻辑
  const handleMouseDown = (e) => {
    const canvas = canvasRef.current
    const rect = canvas.getBoundingClientRect()
    
    // 获取canvas的实际大小和显示大小的比例
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    
    // 将鼠标坐标从显示大小转换为实际canvas大小
    const mouseX = (e.clientX - rect.left) * scaleX
    const mouseY = (e.clientY - rect.top) * scaleY
    setMousePosition({ x: mouseX, y: mouseY })
    
    // 检查是否点击了敌人
    const gameState = gameStateRef.current
    let clickedEnemy = null
    
    for (const enemy of gameState.enemies) {
      // 敌人实际位置需要加上地图边距
      const enemyX = MAP_PADDING + enemy.x
      const enemyY = MAP_PADDING + enemy.y
      
      // 计算鼠标到敌人中心的距离
      const dx = mouseX - enemyX
      const dy = mouseY - enemyY
      const distance = Math.sqrt(dx * dx + dy * dy)
      
      // 如果距离小于敌人半径，说明点击了敌人
      if (distance < enemy.radius) {
        clickedEnemy = enemy
        break
      }
    }
    
    if (clickedEnemy) {
      // 点击了敌人，显示敌人信息
      const enemyName = enemyTypeMap[clickedEnemy.type] || '未知'
      showTooltip(`${enemyName} | 生命: ${clickedEnemy.health} | 攻击: ${clickedEnemy.maxHealth}`)
      return // 阻止后续建筑点击逻辑
    }
    
    // 地图大小和建筑区域大小
    const totalMapSize = MAP_SIZE * GRID_CELL_SIZE
    const buildingAreaSize = BUILDING_GRID_SIZE * GRID_CELL_SIZE
    
    // 计算建筑区域的起始位置（考虑地图边距和居中）
    const buildingAreaStartX = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
    const buildingAreaStartY = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
    
    // 检查鼠标是否在建筑区域内
    if (mouseX >= buildingAreaStartX && mouseX < buildingAreaStartX + buildingAreaSize &&
        mouseY >= buildingAreaStartY && mouseY < buildingAreaStartY + buildingAreaSize) {
      
      // 计算在建筑网格中的坐标
      const gridX = Math.floor((mouseX - buildingAreaStartX) / GRID_CELL_SIZE)
      const gridY = Math.floor((mouseY - buildingAreaStartY) / GRID_CELL_SIZE)
      
      // 确保坐标在有效范围内
      const safeGridX = Math.max(0, Math.min(gridX, BUILDING_GRID_SIZE - 1))
      const safeGridY = Math.max(0, Math.min(gridY, BUILDING_GRID_SIZE - 1))
      
      // 获取点击的建筑
      const building = gameStateRef.current.buildings[safeGridY][safeGridX]
      
      // 计算建筑格子编号（1~16，从左往右从上往下）
      const gridNumber = safeGridY * BUILDING_GRID_SIZE + safeGridX + 1
      console.log(`鼠标按下 - 建筑区域编号: ${gridNumber}, 坐标: (${safeGridX}, ${safeGridY})`)
      
      if (building) {
        // 只有点击有建筑的位置才设置高亮
        setHighlightedGrid({ i: safeGridY, j: safeGridX })
        
        // 显示建筑信息
        const buildingName = buildingTypeMap[building.type] || '未知'
        showTooltip(`${buildingName}建筑 ${building.level}级`)
        
        // 计算鼠标相对于建筑中心的偏移量
        const buildingCenterX = buildingAreaStartX + safeGridX * GRID_CELL_SIZE + GRID_CELL_SIZE / 2
        const buildingCenterY = buildingAreaStartY + safeGridY * GRID_CELL_SIZE + GRID_CELL_SIZE / 2
        const offsetX = mouseX - buildingCenterX
        const offsetY = mouseY - buildingCenterY
        
        // 开始拖动
        setDraggingInfo({
          isDragging: true,
          building: building,
          startGrid: { i: safeGridY, j: safeGridX },
          offsetX: offsetX,
          offsetY: offsetY
        })
      } else {
        // 点击空白区域不高亮
        setHighlightedGrid({ i: -1, j: -1 })
      }
    }
  }
  
  // 重新设计鼠标移动逻辑
  const handleMouseMove = (e) => {
    const canvas = canvasRef.current
    if (canvas) {
      const rect = canvas.getBoundingClientRect()
      
      // 获取canvas的实际大小和显示大小的比例
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      
      // 将鼠标坐标从显示大小转换为实际canvas大小
      const x = (e.clientX - rect.left) * scaleX
      const y = (e.clientY - rect.top) * scaleY
      setMousePosition({ x, y })
      
      if (draggingInfo.isDragging) {
        e.preventDefault()
        // 触发重新渲染，确保拖动的建筑跟随鼠标
        setDraggingInfo(prev => ({ ...prev }))
        
        // 计算地图大小和建筑区域大小
        const totalMapSize = MAP_SIZE * GRID_CELL_SIZE
        const buildingAreaSize = BUILDING_GRID_SIZE * GRID_CELL_SIZE
        
        // 计算建筑区域的起始位置（考虑地图边距和居中）
        const buildingAreaStartX = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
        const buildingAreaStartY = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
        
        // 检查鼠标是否在建筑区域内
        if (x >= buildingAreaStartX && x < buildingAreaStartX + buildingAreaSize &&
            y >= buildingAreaStartY && y < buildingAreaStartY + buildingAreaSize) {
          
          // 计算在建筑网格中的坐标
          const gridX = Math.floor((x - buildingAreaStartX) / GRID_CELL_SIZE)
          const gridY = Math.floor((y - buildingAreaStartY) / GRID_CELL_SIZE)
          
          // 确保坐标在有效范围内
          const safeGridX = Math.max(0, Math.min(gridX, BUILDING_GRID_SIZE - 1))
          const safeGridY = Math.max(0, Math.min(gridY, BUILDING_GRID_SIZE - 1))
          
          // 检查是否在不同的格子上
          if (safeGridY !== draggingInfo.startGrid.i || safeGridX !== draggingInfo.startGrid.j) {
            const targetBuilding = gameStateRef.current.buildings[safeGridY][safeGridX]
            
            if (targetBuilding) {
              // 有目标建筑，检查是否可以合成
              const { building } = draggingInfo
              if (building.level === targetBuilding.level && building.type === targetBuilding.type) {
                // 可以合成，显示绿色高亮
                setDragTargetHighlight({ i: safeGridY, j: safeGridX, type: 'green' })
              } else {
                // 不能合成，显示红色高亮
                setDragTargetHighlight({ i: safeGridY, j: safeGridX, type: 'red' })
              }
            } else {
              // 没有目标建筑（空白位置），显示绿色高亮
              setDragTargetHighlight({ i: safeGridY, j: safeGridX, type: 'green' })
            }
          } else {
            // 在原来的格子上，清空高亮
            setDragTargetHighlight({ i: -1, j: -1, type: 'green' })
          }
        } else {
          // 不在建筑区域内，清空高亮
          setDragTargetHighlight({ i: -1, j: -1, type: 'green' })
        }
      }
    }
  }
  
  // 重新设计鼠标释放逻辑
  const handleMouseUp = (e) => {
    if (draggingInfo.isDragging) {
      const canvas = canvasRef.current
      const rect = canvas.getBoundingClientRect()
      
      // 获取canvas的实际大小和显示大小的比例
      const scaleX = canvas.width / rect.width
      const scaleY = canvas.height / rect.height
      
      // 将鼠标坐标从显示大小转换为实际canvas大小
      const mouseX = (e.clientX - rect.left) * scaleX
      const mouseY = (e.clientY - rect.top) * scaleY
      
      // 地图大小和建筑区域大小
      const totalMapSize = MAP_SIZE * GRID_CELL_SIZE
      const buildingAreaSize = BUILDING_GRID_SIZE * GRID_CELL_SIZE
      
      // 计算建筑区域的起始位置（考虑地图边距和居中）
      const buildingAreaStartX = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
      const buildingAreaStartY = MAP_PADDING + (totalMapSize - buildingAreaSize) / 2
      
      // 检查鼠标是否在建筑区域内
      if (mouseX >= buildingAreaStartX && mouseX < buildingAreaStartX + buildingAreaSize &&
          mouseY >= buildingAreaStartY && mouseY < buildingAreaStartY + buildingAreaSize) {
        
        // 计算在建筑网格中的坐标
        const gridX = Math.floor((mouseX - buildingAreaStartX) / GRID_CELL_SIZE)
        const gridY = Math.floor((mouseY - buildingAreaStartY) / GRID_CELL_SIZE)
        
        // 确保坐标在有效范围内
        const safeGridX = Math.max(0, Math.min(gridX, BUILDING_GRID_SIZE - 1))
        const safeGridY = Math.max(0, Math.min(gridY, BUILDING_GRID_SIZE - 1))
        
        const { building, startGrid } = draggingInfo
        
        // 计算建筑格子编号（1~16，从左往右从上往下）
        const gridNumber = safeGridY * BUILDING_GRID_SIZE + safeGridX + 1
        console.log(`鼠标释放 - 建筑区域编号: ${gridNumber}, 坐标: (${safeGridX}, ${safeGridY})`)
        
        // 检查是否拖到了不同的位置
        if (safeGridY !== startGrid.i || safeGridX !== startGrid.j) {
          
          const targetBuilding = gameStateRef.current.buildings[safeGridY][safeGridX]
          
          if (targetBuilding) {
            // 拖到了另一个建筑上，检查是否可以合成
            if (building.level === targetBuilding.level && building.type === targetBuilding.type) {
              // 可以合成，执行合成逻辑
              // 1. 清空两个建筑位置
              gameStateRef.current.buildings[startGrid.i][startGrid.j] = null
              gameStateRef.current.buildings[safeGridY][safeGridX] = null
              
              // 2. 生成新建筑 - 不包括龙类型
              const buildingTypes = ['tiger', 'bear', 'duck', 'lizard']
              const randomType = buildingTypes[Math.floor(Math.random() * buildingTypes.length)]
              
              // 3. 计算新建筑的位置
              const newBuildingX = buildingAreaStartX + safeGridX * GRID_CELL_SIZE + GRID_CELL_SIZE / 2
              const newBuildingY = buildingAreaStartY + safeGridY * GRID_CELL_SIZE + GRID_CELL_SIZE / 2
              
              // 4. 创建新建筑
              const newBuilding = new Building(
                safeGridX, // gridX
                safeGridY, // gridY
                randomType
              )
              newBuilding.level = building.level + 1
              
              // 5. 放置新建筑
              gameStateRef.current.buildings[safeGridY][safeGridX] = newBuilding
              
              // 显示合成成功提示
              showTooltip('合成成功')
            } else {
              // 不能合成，显示提示
              showTooltip('合成失败，只有相同类型相同等级的建筑可以合成')
            }
          } else {
              // 拖到了空位置，移动建筑
              // 更新建筑的网格坐标
              building.gridX = safeGridX
              building.gridY = safeGridY
              
              // 更新建筑的实际坐标
              const offset = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
              building.x = GRID_CELL_SIZE / 2 + (safeGridX + offset) * GRID_CELL_SIZE
              building.y = GRID_CELL_SIZE / 2 + (safeGridY + offset) * GRID_CELL_SIZE
              
              // 移动建筑
              gameStateRef.current.buildings[safeGridY][safeGridX] = building
              gameStateRef.current.buildings[startGrid.i][startGrid.j] = null
            }
        }
      }
      
      // 结束拖动
      setDraggingInfo({
        isDragging: false,
        building: null,
        startGrid: { i: -1, j: -1 },
        offsetX: 0,
        offsetY: 0
      })
      
      // 清除高亮格子和拖动目标高亮
      setHighlightedGrid({ i: -1, j: -1 })
      setDragTargetHighlight({ i: -1, j: -1, type: 'green' })
    }
  }
  
  // 建筑类型映射，用于显示中文名称
  const buildingTypeMap = {
    tiger: '老虎',
    bear: '熊',
    dragon: '龙',
    duck: '鸭子',
    lizard: '蜥蜴'
  }
  
  // 敌人类型映射，用于显示中文名称
  const enemyTypeMap = {
    tiger: '老虎',
    bear: '熊',
    dragon: '龙',
    duck: '鸭子',
    lizard: '蜥蜴',
    hamster: '仓鼠'
  }
  
  // 显示提示信息
  const showTooltip = (message) => {
    setTooltip({ visible: true, message })
    // 3秒后自动隐藏
    setTimeout(() => {
      setTooltip({ visible: false, message: '' })
    }, 3000)
  }
  
  // 绘制地图
  const drawMap = (ctx) => {
    // 将绘制原点平移到地图左上角（考虑边距）
    ctx.save()
    ctx.translate(MAP_PADDING, MAP_PADDING)
    
    // 绘制跑道（外围一圈）
    ctx.fillStyle = '#e0e0e0'
    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        // 外围一圈是跑道
        if (y === 0 || y === MAP_SIZE - 1 || x === 0 || x === MAP_SIZE - 1) {
          ctx.fillRect(x * GRID_CELL_SIZE, y * GRID_CELL_SIZE, GRID_CELL_SIZE, GRID_CELL_SIZE)
        }
        // 绘制网格线
        ctx.strokeStyle = '#999999'
        ctx.strokeRect(x * GRID_CELL_SIZE, y * GRID_CELL_SIZE, GRID_CELL_SIZE, GRID_CELL_SIZE)
      }
    }
    
    // 绘制起点文字 - 左下角地块居中显示
    ctx.font = '15px Arial'
    ctx.fillStyle = '#000000'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const startX = 0.5 * GRID_CELL_SIZE // 起点x坐标中心点
    const startY = (MAP_SIZE - 0.5) * GRID_CELL_SIZE // 起点y坐标中心点
    ctx.fillText('起点', startX, startY)
    
    // 绘制精英文字 - 右上角地块（龙刷新位置）居中显示
    const eliteX = (MAP_SIZE - 0.5) * GRID_CELL_SIZE // 右上角x坐标中心点
    const eliteY = 0.5 * GRID_CELL_SIZE // 右上角y坐标中心点
    ctx.fillStyle = '#000000' // 黑色文字，与起点文字保持一致
    ctx.fillText('精英', eliteX, eliteY)
    
    // 绘制建筑区域（中间4*4）
    const offset = (MAP_SIZE - BUILDING_GRID_SIZE) / 2
    ctx.fillStyle = '#f5f5f5'
    for (let y = 0; y < BUILDING_GRID_SIZE; y++) {
      for (let x = 0; x < BUILDING_GRID_SIZE; x++) {
        ctx.fillRect(
          (x + offset) * GRID_CELL_SIZE,
          (y + offset) * GRID_CELL_SIZE,
          GRID_CELL_SIZE,
          GRID_CELL_SIZE
        )
      }
    }
    
    ctx.restore()
  }

  // 更新主角位置
  const updatePlayerPosition = () => {
    // 只有游戏未暂停时才更新主角位置
    if (gameStateRef.current.isPaused) return
    
    const player = gameStateRef.current.player
    const path = gameStateRef.current.path
    const gameSpeed = gameStateRef.current.gameSpeed
    
    // 移动到下一个路径点
    const currentPoint = path[gameStateRef.current.playerPathIndex]
    const dx = currentPoint.x - player.x
    const dy = currentPoint.y - player.y
    const distance = Math.sqrt(dx * dx + dy * dy)
    
    if (distance < player.speed * gameSpeed) {
      // 到达当前路径点，移动到下一个
      gameStateRef.current.playerPathIndex++
      if (gameStateRef.current.playerPathIndex >= path.length) {
        // 主角回到起点，完成一圈
        gameStateRef.current.playerPathIndex = 0
        gameStateRef.current.laps++
        updateGameState()
        
        // 生成龙 - 只有当主角回到起点（左下角）时才生成龙
        const dragonX = GRID_CELL_SIZE / 2 + 5 * GRID_CELL_SIZE // 右上角x坐标
        const dragonY = GRID_CELL_SIZE / 2 // 右上角y坐标
        if (gameStateRef.current.enemies.length < gameStateRef.current.maxEnemyCount) {
          gameStateRef.current.enemies.push(new Entity(
            dragonX,
            dragonY,
            'dragon',
            Math.floor(Math.random() * 4),
            gameStateRef.current.laps, // 龙的等级等于当前圈数
            18, // 龙的体积是普通敌人的1.5倍（12 * 1.5 = 18）
            getTimeCoefficient()
          ))
          gameStateRef.current.enemyCount++
          updateGameState()
        }
        
        // 检查是否需要生成boss
        if (!gameStateRef.current.hasBossSpawned && 
            (gameStateRef.current.laps >= TOTAL_LAPS || gameStateRef.current.timeLeft <= 0)) {
          spawnBoss()
        }
      }
    } else {
      // 向当前路径点移动，应用游戏速度
      player.x += (dx / distance) * player.speed * gameSpeed
      player.y += (dy / distance) * player.speed * gameSpeed
      
      // 更新方向
      if (Math.abs(dx) > Math.abs(dy)) {
        player.direction = dx > 0 ? 0 : 2 // 右或左
      } else {
        player.direction = dy > 0 ? 1 : 3 // 下或上
      }
    }
  }

  // 重新开始游戏
  const restartGame = () => {
    // 简化为直接刷新网页，彻底重置所有游戏状态
    window.location.reload()
  }

  // 渲染游戏 - 添加时间增量计算
  const render = (currentTime) => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const gameState = gameStateRef.current
    
    // 计算时间增量
    const deltaTime = lastTimeRef.current ? currentTime - lastTimeRef.current : 16 // 默认16ms
    lastTimeRef.current = currentTime
    
    // 清空画布
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    
    // 绘制地图
    drawMap(ctx)
    
    // 绘制建筑区域 - 添加边距偏移
    ctx.save()
    ctx.translate(MAP_PADDING, MAP_PADDING)
    for (let i = 0; i < BUILDING_GRID_SIZE; i++) {
      for (let j = 0; j < BUILDING_GRID_SIZE; j++) {
        const building = gameState.buildings[i][j]
        drawBuilding(ctx, building, j, i)
        
        // 只有游戏未失败且未暂停时才更新建筑进度
        if (!gameState.isGameOver && !gameState.isPaused) {
          // 应用游戏速度到建筑进度更新
          if (building && building.update(deltaTime * gameState.gameSpeed)) {
            spawnEnemy(building.type, { x: building.x, y: building.y }, building.level)
          }
        }
      }
    }
    ctx.restore()
    
    // 更新特效 - 只有游戏未失败且未暂停时才更新
    if (!gameState.isGameOver && !gameState.isPaused) {
      // 遍历特效数组，更新和移除过期特效
      for (let i = gameState.effects.length - 1; i >= 0; i--) {
        const effect = gameState.effects[i]
        
        // 更新特效帧
        effect.frame++
        effect.duration--
        
        // 移除过期特效
        if (effect.duration <= 0) {
          gameState.effects.splice(i, 1)
          continue
        }
      }
    }
    
    // 渲染特效
    ctx.save()
    ctx.translate(MAP_PADDING, MAP_PADDING)
    gameState.effects.forEach((effect) => {
      if (effect.type === 'upgrade') {
        // 绘制升级特效
        // 计算特效大小和透明度
        const scale = 1 + Math.sin(effect.frame * 0.2) * 0.3
        const alpha = Math.min(1, effect.duration / 30)
        
        // 获取特效的当前位置（跟随目标）
        const x = effect.target ? effect.target.x : effect.x
        const y = effect.target ? effect.target.y : effect.y
        
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.translate(x, y)
        ctx.scale(scale, scale)
        
        // 绘制升级特效的外环
        ctx.strokeStyle = '#ffd700'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(0, 0, 30 + Math.sin(effect.frame * 0.3) * 5, 0, Math.PI * 2)
        ctx.stroke()
        
        // 绘制升级特效的内环
        ctx.strokeStyle = '#ffed4e'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(0, 0, 20 + Math.sin(effect.frame * 0.4) * 3, 0, Math.PI * 2)
        ctx.stroke()
        
        // 绘制升级特效的星星
        ctx.fillStyle = '#ffffff'
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2 + effect.frame * 0.1
          const distance = 25 + Math.sin(effect.frame * 0.2 + i) * 5
          const starX = Math.cos(angle) * distance
          const starY = Math.sin(angle) * distance
          
          ctx.beginPath()
          ctx.arc(starX, starY, 2 + Math.sin(effect.frame * 0.5 + i) * 1, 0, Math.PI * 2)
          ctx.fill()
        }
        
        ctx.restore()
      }
    })
    ctx.restore()
    
    // 更新敌人 - 只有游戏未失败且未暂停时才更新
    if (!gameState.isGameOver && !gameState.isPaused) {
      gameState.enemies.forEach((enemy, index) => {
        const dxToPlayer = gameState.player.x - enemy.x
        const dyToPlayer = gameState.player.y - enemy.y
        const distanceToPlayer = Math.sqrt(dxToPlayer * dxToPlayer + dyToPlayer * dyToPlayer)
        
        // 检查敌人是否处于打飞状态
        if (enemy.isFlying) {
          // 执行打飞逻辑
          // 更新位置：应用速度和重力
          enemy.x += enemy.flyVelocityX * gameState.gameSpeed
          enemy.y += enemy.flyVelocityY * gameState.gameSpeed
          
          // 应用重力
          enemy.flyVelocityY += enemy.flyGravity * gameState.gameSpeed
          
          // 减少打飞持续时间
          enemy.flyDuration -= gameState.gameSpeed
          
          // 检查打飞效果是否结束
          if (enemy.flyDuration <= 0) {
            // 打飞效果结束，移除敌人
            gameState.enemies.splice(index, 1)
            gameState.enemyCount--
            updateGameState()
          }
        } else {
          // 正常敌人逻辑
          // 检测主角是否进入追击范围
          if (distanceToPlayer <= enemy.chaseDistance) {
            enemy.isChasing = true
          } else if (enemy.isChasing) {
            // 主角离开追击范围，直接返回巡逻状态
            enemy.isChasing = false
          }
          
          if (enemy.isChasing) {
            // 追击状态：向主角移动
            const oldX = enemy.x
            const oldY = enemy.y
            
            const angle = Math.atan2(dyToPlayer, dxToPlayer)
            enemy.x += Math.cos(angle) * enemy.chaseSpeed * gameState.gameSpeed
            enemy.y += Math.sin(angle) * enemy.chaseSpeed * gameState.gameSpeed
            
            // 更新方向
            if (Math.abs(dxToPlayer) > Math.abs(dyToPlayer)) {
              enemy.direction = dxToPlayer > 0 ? 0 : 2 // 右或左
            } else {
              enemy.direction = dyToPlayer > 0 ? 1 : 3 // 下或上
            }
            
            // 检查是否超出出生点方块
            const currentGridX = Math.floor(enemy.x / GRID_CELL_SIZE)
            const currentGridY = Math.floor(enemy.y / GRID_CELL_SIZE)
            
            if (
              // 超出出生点方块
              currentGridX !== enemy.spawnGridX || currentGridY !== enemy.spawnGridY
            ) {
              // 超出范围，恢复原位置
              enemy.x = oldX
              enemy.y = oldY
            }
          } else {
            // 巡逻状态：严格限制在出生点方块内，并缩小20%的巡逻区域
            // 随机改变方向
            const randomMove = Math.random() < 0.02 // 2%概率改变方向
            if (randomMove) {
              enemy.direction = Math.floor(Math.random() * 4)
            }
            
            // 尝试移动
            const oldX = enemy.x
            const oldY = enemy.y
            
            switch (enemy.direction) {
              case 0: enemy.x += enemy.patrolSpeed * gameState.gameSpeed; break
              case 1: enemy.y += enemy.patrolSpeed * gameState.gameSpeed; break
              case 2: enemy.x -= enemy.patrolSpeed * gameState.gameSpeed; break
              case 3: enemy.y -= enemy.patrolSpeed * gameState.gameSpeed; break
            }
            
            // 检查是否超出出生点方块
            const currentGridX = Math.floor(enemy.x / GRID_CELL_SIZE)
            const currentGridY = Math.floor(enemy.y / GRID_CELL_SIZE)
            
            // 检查是否超出缩小后的巡逻区域
            const dxToSpawn = enemy.x - enemy.spawnX
            const dyToSpawn = enemy.y - enemy.spawnY
            
            if (
              // 超出出生点方块
              currentGridX !== enemy.spawnGridX || currentGridY !== enemy.spawnGridY ||
              // 超出缩小20%的巡逻区域（绝对值检查）
              Math.abs(dxToSpawn) > enemy.patrolBoundary ||
              Math.abs(dyToSpawn) > enemy.patrolBoundary
            ) {
              // 超出范围，恢复原位置
              enemy.x = oldX
              enemy.y = oldY
              // 改变方向
              enemy.direction = (enemy.direction + 2) % 4
            }
          }
        }
        
        // 绘制敌人 - 添加边距偏移
        ctx.save()
        ctx.translate(MAP_PADDING, MAP_PADDING)
        drawEntity(ctx, enemy)
        ctx.restore()
        
        // 检查主角是否碰撞敌人（战斗）
        if (distanceToPlayer < gameState.player.radius + enemy.radius) {
          // 战斗逻辑：主角和敌人互相扣除生命值
          // 主角攻击力：使用attack属性
          const playerDamage = gameState.player.attack
          // 敌人攻击力：等于敌人最大生命值
          const enemyDamage = enemy.maxHealth
          
          // 敌人扣除生命值
          enemy.health -= playerDamage
          
          // 主角扣除生命值
          gameState.player.health -= enemyDamage
          
          // 确保生命值不小于0且不大于最大生命值
          enemy.health = Math.max(0, Math.min(enemy.maxHealth, enemy.health))
          gameState.player.health = Math.max(0, Math.min(gameState.player.maxHealth, gameState.player.health))
          
          // 检查敌人是否被击败且未处理
          if (enemy.health <= 0 && !enemy.isDefeated) {
            // 标记敌人为已处理，避免重复触发
            enemy.isDefeated = true
            
            // 击败敌人，获得经验值
            gameState.player.exp += enemy.expReward
            
            // 添加控制台日志，显示经验增长信息
            console.log(`打败了等级${enemy.level}的${enemy.type === 'hamster' ? '仓鼠' : enemy.type === 'dragon' ? '龙' : '敌人'}，获得${enemy.expReward}点经验值。`)
            
            // 击败敌人，掉落金币
            const goldReward = 5 * enemy.level
            gameState.gold += goldReward
            
            // 检查是否升级
            if (gameState.player.exp >= gameState.player.maxExp) {
              gameState.player.level++
              gameState.player.exp -= gameState.player.maxExp
              // 更新经验上限：根据新等级从数组获取，26级及以上固定为100000000
              gameState.player.maxExp = gameState.player.level <= HERO_EXP_CAP.length ? 
                HERO_EXP_CAP[gameState.player.level - 1] : 100000000
              // 回满血
              gameState.player.health = gameState.player.maxHealth
              
              // 升级特效：在控制台输出提示
              console.log(`英雄升级！当前等级：${gameState.player.level}`)
              
              // 升级特效：在主角位置添加视觉效果
              const upgradeEffect = {
                target: gameState.player, // 特效跟随的目标
                type: 'upgrade',
                duration: 60, // 持续60帧
                frame: 0
              }
              // 将特效添加到gameState中
              gameState.effects.push(upgradeEffect)
              
              // 暂停游戏，显示升级选择界面
              gameState.isPaused = true
              setIsPaused(true)
              setUpgradeChoiceVisible(true)
            }
            
            // 设置打飞效果
            enemy.isFlying = true
            // 计算打飞方向：远离主角
            const dx = enemy.x - gameState.player.x
            const dy = enemy.y - gameState.player.y
            const distance = Math.sqrt(dx * dx + dy * dy)
            const angle = Math.atan2(dy, dx)
            // 设置打飞速度
            const flySpeed = 5 + Math.random() * 3 // 5-8的随机速度
            enemy.flyVelocityX = Math.cos(angle) * flySpeed
            enemy.flyVelocityY = Math.sin(angle) * flySpeed - Math.random() * 2 // 向上有一些随机偏移
            enemy.flyDuration = 30 // 打飞效果持续30帧
            
            // 更新游戏状态
            updateGameState()
          }
          
          // 检查主角是否战斗失败
          if (gameState.player.health <= 0) {
            // 游戏失败
            gameState.isGameOver = true
            updateGameState()
          }
        }
      })
    } else {
      // 游戏失败或暂停时，只绘制敌人，不更新
      gameState.enemies.forEach((enemy) => {
        ctx.save()
        ctx.translate(MAP_PADDING, MAP_PADDING)
        drawEntity(ctx, enemy)
        ctx.restore()
      })
      
      // 绘制特效（即使游戏暂停或失败也显示）
      ctx.save()
      ctx.translate(MAP_PADDING, MAP_PADDING)
      gameState.effects.forEach((effect) => {
        if (effect.type === 'upgrade') {
          // 绘制升级特效
          // 计算特效大小和透明度
          const scale = 1 + Math.sin(effect.frame * 0.2) * 0.3
          const alpha = Math.min(1, effect.duration / 30)
          
          // 获取特效的当前位置（跟随目标）
          const x = effect.target ? effect.target.x : effect.x
          const y = effect.target ? effect.target.y : effect.y
          
          ctx.save()
          ctx.globalAlpha = alpha
          ctx.translate(x, y)
          ctx.scale(scale, scale)
          
          // 绘制升级特效的外环
          ctx.strokeStyle = '#ffd700'
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(0, 0, 30 + Math.sin(effect.frame * 0.3) * 5, 0, Math.PI * 2)
          ctx.stroke()
          
          // 绘制升级特效的内环
          ctx.strokeStyle = '#ffed4e'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(0, 0, 20 + Math.sin(effect.frame * 0.4) * 3, 0, Math.PI * 2)
          ctx.stroke()
          
          // 绘制升级特效的星星
          ctx.fillStyle = '#ffffff'
          for (let i = 0; i < 8; i++) {
            const angle = (i / 8) * Math.PI * 2 + effect.frame * 0.1
            const distance = 25 + Math.sin(effect.frame * 0.2 + i) * 5
            const starX = Math.cos(angle) * distance
            const starY = Math.sin(angle) * distance
            
            ctx.beginPath()
            ctx.arc(starX, starY, 2 + Math.sin(effect.frame * 0.5 + i) * 1, 0, Math.PI * 2)
            ctx.fill()
          }
          
          ctx.restore()
        }
      })
      ctx.restore()
    }
    
    // 更新并绘制主角 - 添加边距偏移
    // 只有游戏未失败且未暂停时才更新主角位置
    if (!gameState.isGameOver && !gameState.isPaused) {
      updatePlayerPosition()
    }
    ctx.save()
    ctx.translate(MAP_PADDING, MAP_PADDING)
    drawEntity(ctx, gameState.player)
    ctx.restore()
    
    // 绘制正在拖动的建筑
    if (draggingInfo.isDragging && !gameState.isGameOver && !gameState.isPaused) {
      ctx.save()
      ctx.globalAlpha = 0.8 // 设置半透明效果
      
      // 直接使用mousePosition状态计算拖动建筑的位置
      const x = mousePosition.x - draggingInfo.offsetX
      const y = mousePosition.y - draggingInfo.offsetY
      
      // 绘制建筑的emoji
      ctx.font = `${12 * 2}px Arial`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      
      let emoji = '❓'
      switch (draggingInfo.building.type) {
        case 'tiger': emoji = '🐯'; break
        case 'bear': emoji = '🐻'; break
        case 'dragon': emoji = '🐉'; break
        case 'duck': emoji = '🦆'; break
        case 'lizard': emoji = '🦎'; break
        default: emoji = '❓'
      }
      ctx.fillText(emoji, x, y)
      
      // 绘制建筑等级
      ctx.fillStyle = '#000000'
      ctx.font = `${14}px Arial`
      ctx.textAlign = 'right'
      ctx.textBaseline = 'top'
      ctx.fillText(draggingInfo.building.level, x + 10, y - 15)
      
      ctx.restore()
    }
    
    // 继续游戏循环
    animationRef.current = requestAnimationFrame(render)
  }

  // 游戏循环
  const gameLoop = () => {
    lastTimeRef.current = performance.now()
    render(lastTimeRef.current)
  }

  // 格式化时间
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  return (
    <div style={{ 
      display: 'flex', 
      flexDirection: 'column', 
      alignItems: 'center',
      width: '100%',
      maxWidth: '100vw',
      padding: '10px',
      boxSizing: 'border-box',
      position: 'relative'
    }}>
      {/* 提示信息 */}
      {tooltip.visible && (
        <div style={{
          position: 'fixed',
          top: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          backgroundColor: 'rgba(0, 0, 0, 0.7)',
          color: '#ffffff',
          padding: '8px 16px',
          borderRadius: '4px',
          fontSize: '14px',
          fontWeight: 'bold',
          zIndex: 1000,
          textAlign: 'center',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)'
        }}>
          {tooltip.message}
        </div>
      )}
      
      {/* 升级选择界面 */}
      {upgradeChoiceVisible && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 2000
        }}>
          <div style={{
            width: '90%',
            maxWidth: '600px',
            backgroundColor: '#fff',
            borderRadius: '12px',
            padding: '20px',
            textAlign: 'center'
          }}>
            <h2 style={{ marginBottom: '20px', fontSize: '20px', color: '#333' }}>英雄升级！选择一项强化</h2>
            <div style={{
              display: 'flex',
              gap: '15px',
              flexDirection: 'column',
              alignItems: 'center'
            }}>
              {/* 选项1：攻击力提升 */}
              <div 
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  padding: '15px',
                  borderRadius: '8px',
                  border: '2px solid #1890ff',
                  cursor: 'pointer',
                  backgroundColor: '#f0f9ff',
                  transition: 'all 0.3s ease'
                }}
                onClick={() => {
                  // 应用攻击力提升
                  const level = gameStateRef.current.player.level;
                  gameStateRef.current.player.attack += (level - 1) * 10;
                  // 关闭选择界面，继续游戏
                  setUpgradeChoiceVisible(false);
                  gameStateRef.current.isPaused = false;
                  setIsPaused(false);
                }}
              >
                <div style={{ fontSize: '36px', marginBottom: '10px' }}>⚔️</div>
                <h3 style={{ margin: '0 0 8px 0', color: '#1890ff' }}>攻击力强化</h3>
                <p style={{ margin: '0', color: '#666', fontSize: '14px' }}>获得 {(gameStateRef.current.player.level - 1) * 10} 点攻击力</p>
              </div>
              
              {/* 选项2：生命值提升 */}
              <div 
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  padding: '15px',
                  borderRadius: '8px',
                  border: '2px solid #52c41a',
                  cursor: 'pointer',
                  backgroundColor: '#f6ffed',
                  transition: 'all 0.3s ease'
                }}
                onClick={() => {
                  // 应用生命值提升
                  const level = gameStateRef.current.player.level;
                  const healthIncrease = (level - 1) * 100;
                  gameStateRef.current.player.maxHealth += healthIncrease;
                  gameStateRef.current.player.health += healthIncrease;
                  // 关闭选择界面，继续游戏
                  setUpgradeChoiceVisible(false);
                  gameStateRef.current.isPaused = false;
                  setIsPaused(false);
                }}
              >
                <div style={{ fontSize: '36px', marginBottom: '10px' }}>❤️</div>
                <h3 style={{ margin: '0 0 8px 0', color: '#52c41a' }}>生命值强化</h3>
                <p style={{ margin: '0', color: '#666', fontSize: '14px' }}>获得 {(gameStateRef.current.player.level - 1) * 100} 点生命值</p>
              </div>
              
              {/* 选项3：恢复速度提升 */}
              <div 
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  padding: '15px',
                  borderRadius: '8px',
                  border: '2px solid #faad14',
                  cursor: 'pointer',
                  backgroundColor: '#fffbe6',
                  transition: 'all 0.3s ease'
                }}
                onClick={() => {
                  // 应用恢复速度提升
                  const level = gameStateRef.current.player.level;
                  const regenIncrease = (level - 1) * 20;
                  setExtraRegeneration(prev => prev + regenIncrease);
                  // 关闭选择界面，继续游戏
                  setUpgradeChoiceVisible(false);
                  gameStateRef.current.isPaused = false;
                  setIsPaused(false);
                }}
              >
                <div style={{ fontSize: '36px', marginBottom: '10px' }}>💧</div>
                <h3 style={{ margin: '0 0 8px 0', color: '#faad14' }}>恢复力强化</h3>
                <p style={{ margin: '0', color: '#666', fontSize: '14px' }}>获得 {(gameStateRef.current.player.level - 1) * 20} 点恢复速度</p>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* 地图上方UI：圈数、倒计时、敌人数量和进度条 */}
      <div style={{ 
        width: '100%',
        marginBottom: 10
      }}>
        <Card size="small" style={{ borderRadius: 8, width: '100%', position: 'relative' }}>
          {/* 左上角游戏控制按钮 */}
          <div style={{ 
            position: 'absolute', 
            top: '8px', 
            left: '8px', 
            display: 'flex', 
            gap: '8px',
            zIndex: 10
          }}>
            {/* 暂停/继续按钮 */}
            <Button 
              size="small" 
              onClick={() => {
                setIsPaused(prev => {
                  const newState = !prev;
                  gameStateRef.current.isPaused = newState;
                  return newState;
                });
              }} 
              style={{ padding: '4px 8px', fontSize: '12px' }}
              type={isPaused ? 'primary' : 'default'}
            >
              {isPaused ? '继续' : '暂停'}
            </Button>
            
            {/* 倍速切换按钮 */}
            <Button 
              size="small" 
              onClick={() => {
                setGameSpeed(prev => {
                  const newState = prev === 1 ? 2 : 1;
                  gameStateRef.current.gameSpeed = newState;
                  return newState;
                });
              }} 
              style={{ padding: '4px 8px', fontSize: '12px' }}
              type={gameSpeed === 2 ? 'primary' : 'default'}
            >
              {gameSpeed}x速
            </Button>
          </div>
          
          {/* 右上角时间系数显示 */}
          <div style={{ 
            position: 'absolute', 
            top: '8px', 
            right: '8px', 
            fontSize: '10px', 
            fontWeight: 'bold', 
            color: '#000000',
            zIndex: 10
          }}>
            时间系数: {getTimeCoefficient().toFixed(2)}
          </div>
          
          <Space direction="vertical" size={0} style={{ width: '100%' }}>
            {/* 圈数和倒计时 - 分两行显示 */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', marginTop: '8px' }}>
              <div style={{ fontSize: '16px', fontWeight: 'bold', margin: 0 }}>圈数: {gameState.laps}/{TOTAL_LAPS}</div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#ff4d4f', margin: 0 }}>{formatTime(gameState.timeLeft)}</div>
            </div>
            {/* 敌人数量进度条 - Canvas绘制 */}
            <canvas
              ref={enemyProgressCanvasRef}
              width={400}
              height={8}
              style={{ width: '100%', height: '8px', margin: '2px 0' }}
            />
            
            {/* 敌人数量文本 - 居中显示，位于进度条下方 */}
            <div style={{ 
              textAlign: 'center', 
              fontSize: '14px', 
              fontWeight: 'bold', 
              color: '#333333',
              margin: 0
            }}>
              敌人数量: {gameState.enemyCount}/{gameStateRef.current.maxEnemyCount}
            </div>
          </Space>
        </Card>
      </div>
      
      {/* 游戏画布容器，确保居中 */}
      <div style={{ 
        display: 'flex',
        justifyContent: 'center',
        width: '100%',
        maxWidth: `${MAP_SIZE * GRID_CELL_SIZE}px`,
        margin: '0 auto'
      }}>
        <canvas
          ref={canvasRef}
          width={(MAP_SIZE * GRID_CELL_SIZE) + (2 * MAP_PADDING)}
          height={(MAP_SIZE * GRID_CELL_SIZE) + (2 * MAP_PADDING)}
          style={{ 
            border: '2px solid #000000', 
            backgroundColor: '#ffffff',
            maxWidth: '100%',
            height: 'auto',
            cursor: draggingInfo.isDragging ? 'grabbing' : 'grab'
          }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
      </div>
      
      {/* 游戏失败强提示 */}
      {gameStateRef.current.isGameOver && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 2000,
          color: '#ffffff'
        }}>
          <h1 style={{ fontSize: '36px', marginBottom: '20px' }}>游戏失败！</h1>
          <p style={{ fontSize: '18px', marginBottom: '30px' }}>你的冒险结束了，重新开始挑战吧！</p>
          <Button
            type="primary"
            size="large"
            onClick={restartGame}
            style={{ fontSize: '20px', padding: '12px 32px' }}
          >
            重新开始
          </Button>
        </div>
      )}
      
      {/* 地图下方UI */}
      <div style={{ 
        marginTop: 10, 
        width: '100%',
        maxWidth: `${MAP_SIZE * GRID_CELL_SIZE}px`,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}>
        {/* 主角信息卡片 */}
        <Card 
          size="small" 
          style={{ borderRadius: 8, cursor: 'pointer' }}
          onClick={() => setPlayerStatsVisible(!playerStatsVisible)}
        >
          <Space direction="vertical" size="small" style={{ width: '100%' }}>
            {/* 主角信息 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%' }}>
              {/* 主角EMOJI */}
              <div style={{ fontSize: '32px' }}>🐼</div>
              
              {/* 主角信息和进度条 */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '5px' }}>
                {/* 等级 */}
                <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#333333' }}>
                  等级: {gameStateRef.current.player?.level || 1}
                </div>
                
                {/* 生命值 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ fontSize: '12px', color: '#555555', minWidth: '80px' }}>
                    生命值: {gameStateRef.current.player?.health || 100}/{gameStateRef.current.player?.maxHealth || 100}
                  </div>
                  <Progress 
                    percent={(gameStateRef.current.player?.health / gameStateRef.current.player?.maxHealth * 100) || 100} 
                    size="small" 
                    strokeColor="#52c41a" 
                    style={{ flex: 1, margin: 0 }}
                    showInfo={false}
                  />
                </div>
                
                {/* 经验值 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ fontSize: '12px', color: '#555555', minWidth: '80px' }}>
                    经验值: {gameStateRef.current.player?.exp || 0}/{gameStateRef.current.player?.maxExp || 100}
                  </div>
                  <Progress 
                    percent={(gameStateRef.current.player?.exp / gameStateRef.current.player?.maxExp * 100) || 0} 
                    size="small" 
                    strokeColor="#1890ff" 
                    style={{ flex: 1, margin: 0 }}
                    showInfo={false}
                  />
                </div>
              </div>
            </div>
          </Space>
        </Card>
        
        {/* 主角属性弹窗 */}
        {playerStatsVisible && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 3000
          }}>
            <div style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: 20,
              width: '90%',
              maxWidth: 400,
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)'
            }}>
              <h2 style={{
                margin: '0 0 20px 0',
                fontSize: 20,
                fontWeight: 'bold',
                textAlign: 'center'
              }}>🐼 主角属性</h2>
              
              <div style={{ marginBottom: 20 }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: 16 }}>基本属性</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>等级:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.player?.level || 1}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>生命值:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.player?.health || 100}/{gameStateRef.current.player?.maxHealth || 100}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>攻击力:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.player?.attack || 10}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>经验值:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.player?.exp || 0}/{gameStateRef.current.player?.maxExp || 100}</span>
                  </div>
                </div>
              </div>
              
              <div style={{ marginBottom: 20 }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: 16 }}>恢复属性</h3>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>每秒恢复:</span>
                  <span style={{ fontWeight: 'bold', color: '#52c41a' }}>{5 + extraRegeneration}点生命值</span>
                </div>
              </div>
              
              <div style={{ marginBottom: 20 }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: 16 }}>其他属性</h3>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>移动速度:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.player?.speed || 1.5}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>跑圈数:</span>
                    <span style={{ fontWeight: 'bold' }}>{gameStateRef.current.laps || 0}/{TOTAL_LAPS}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>当前金币:</span>
                    <span style={{ fontWeight: 'bold', color: '#faad14' }}>{gameStateRef.current.gold || 0}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>存活时间:</span>
                    <span style={{ fontWeight: 'bold' }}>{TOTAL_TIME - (gameStateRef.current.timeLeft || 0)}秒</span>
                  </div>
                </div>
              </div>
              
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <Button 
                  type="primary" 
                  onClick={() => setPlayerStatsVisible(false)}
                >
                  关闭
                </Button>
              </div>
            </div>
          </div>
        )}
        
        {/* 金币和操作按钮卡片 */}
        <Card size="small" style={{ borderRadius: 8 }}>
          <Space direction="vertical" size="small" style={{ width: '100%' }}>
            {/* 金币和操作按钮 */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#faad14' }}>
                金币: {gameState.gold}
              </div>
              <Space size="middle">
                <Button 
                  type="primary" 
                  size="default" 
                  onClick={summonBuilding}
                  style={{ padding: '4px 16px', fontSize: '14px' }}
                  disabled={gameStateRef.current.isGameOver}
                >
                  召唤 (20)
                </Button>
                <Button 
                  danger 
                  size="default" 
                  onClick={upgradeBuilding}
                  style={{ padding: '4px 16px', fontSize: '14px' }}
                  disabled={gameStateRef.current.isGameOver}
                >
                  强化 (20)
                </Button>
              </Space>
            </div>
          </Space>
        </Card>
      </div>
    </div>
  )
}

export default Game