import photo01 from '../../assets/design/photo-01.svg'
import photo02 from '../../assets/design/photo-02.svg'
import photo03 from '../../assets/design/photo-03.svg'
import photo04 from '../../assets/design/photo-04.svg'

export interface DemoPhoto {
  src: string
  alt: string
  title: string
  caption: string
  orientation: 'landscape' | 'portrait' | 'square'
}

/** Synthetic technical figures retained for the Project Log comparison. */
export const demoPhotos: DemoPhoto[] = [
  {
    src: photo01.src,
    alt: '蓝色与青色几何块构成的城市天际线示意图',
    title: '城市边界',
    caption: '城市切片 / 01 · 合成画面用于检查横向大图与图注布局',
    orientation: 'landscape',
  },
  {
    src: photo02.src,
    alt: '绿色电路板网格与方形元件构成的硬件示意图',
    title: '信号路径',
    caption: '原型记录 / 02 · 用于检查技术图片与说明文字',
    orientation: 'square',
  },
  {
    src: photo03.src,
    alt: '深蓝和白色三角形构成的山地轮廓示意图',
    title: '远山之间',
    caption: '旅途切片 / 03 · 用于检查竖向照片和移动端比例',
    orientation: 'portrait',
  },
  {
    src: photo04.src,
    alt: '橙色与黑色几何块构成的街道光影示意图',
    title: '街角光线',
    caption: '城市切片 / 04 · 用于检查成组图片的视觉节奏',
    orientation: 'landscape',
  },
]

export const pixivPhotos: DemoPhoto[] = [
  {
    src: '/demo/pixiv-109358771.webp',
    alt: '星空与流星下，两人站在浅海水面旁',
    title: '浅滩流星',
    caption: '流星越过云海，两人在浅滩并肩',
    orientation: 'landscape',
  },
  {
    src: '/demo/pixiv-115079713.webp',
    alt: '红伞下，蓝发与白发角色靠在一起',
    title: '红伞之下',
    caption: '红伞下，两人靠在一起',
    orientation: 'portrait',
  },
  {
    src: '/demo/pixiv-115196629.webp',
    alt: '车厢里，蓝发角色坐在映着发光文字的窗边',
    title: '车窗文字',
    caption: '车厢窗边，蓝色身影与发光文字',
    orientation: 'landscape',
  },
  {
    src: '/demo/pixiv-115320125.webp',
    alt: '紫色天光下，两人蹲在浅水中看着微光',
    title: '浅水微光',
    caption: '紫色天光下，浅水间围着一点微光',
    orientation: 'landscape',
  },
  {
    src: '/demo/pixiv-119187643.webp',
    alt: '蓝天与金属结构前，白发角色在前景比出手势',
    title: '小手势',
    caption: '蓝天之下，靠近镜头的白发角色比出小手势',
    orientation: 'landscape',
  },
  {
    src: '/demo/pixiv-122052609.webp',
    alt: '晚霞中，蓝发与白发角色闭眼依偎',
    title: '晚霞依偎',
    caption: '晚霞映着相互依偎的两人',
    orientation: 'portrait',
  },
  {
    src: '/demo/pixiv-124222333.webp',
    alt: '晴空下，蓝发少女举起双手露出笑容',
    title: '晴空笑容',
    caption: '晴空下，蓝发少女举起双手露出笑容',
    orientation: 'portrait',
  },
  {
    src: '/demo/pixiv-125578889.webp',
    alt: '蓝色雨伞下，两人站在带波纹的水面上',
    title: '蓝伞与水面',
    caption: '蓝伞与水面，倒映着并肩的两人',
    orientation: 'portrait',
  },
  {
    src: '/demo/pixiv-125666748.webp',
    alt: '星形装饰前，蓝发少女比出剪刀手，白发角色在身后',
    title: '星光合影',
    caption: '星形装饰间，前排的蓝发少女比出剪刀手',
    orientation: 'portrait',
  },
]

export const travelPhotos: DemoPhoto[] = [
  {
    src: '/demo/travel-20240809-6823.webp',
    alt: '蓝调时刻，海上灯塔亮起暖光',
    title: '海上灯塔',
    caption: '蓝调时刻，海上灯塔亮起暖光',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-6951.webp',
    alt: '仰视大三巴的石柱与拱门',
    title: '石柱与拱门',
    caption: '仰视大三巴的石柱与拱门',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-6958.webp',
    alt: '大三巴牌坊正面的壁龛与雕像',
    title: '牌坊正面',
    caption: '大三巴牌坊正面，壁龛与雕像清晰可见',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-6976.webp',
    alt: '蓝天白云下的大三巴侧面石柱',
    title: '大三巴侧面',
    caption: '大三巴侧面，石柱伸向蓝天白云',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-7026.webp',
    alt: '夜色里亮着暖光的老式壁灯',
    title: '夜色壁灯',
    caption: '夜色里，一盏老式壁灯照亮墙面',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-7855.webp',
    alt: '现代建筑的白色穹顶与玻璃连廊',
    title: '穹顶与连廊',
    caption: '白色穹顶与玻璃连廊切开晴朗天空',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240810-7908.webp',
    alt: '红金穹顶与中央圆形天窗',
    title: '红金穹顶',
    caption: '红金穹顶围绕中央天窗层层展开',
    orientation: 'landscape',
  },
  {
    src: '/demo/travel-20240812-8084.webp',
    alt: '桥下交错的黄色钢梁与黑色阴影',
    title: '桥下钢梁',
    caption: '从桥下仰望黄色钢梁与阴影',
    orientation: 'landscape',
  },
  {
    src: '/demo/travel-20240813-8753.webp',
    alt: '白云、树冠与现代建筑的曲面外墙',
    title: '曲面外墙',
    caption: '白云、树冠与现代建筑的曲面外墙',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20240813-9121.webp',
    alt: 'Exchange Square 的金属标识与玻璃幕墙',
    title: 'Exchange Square',
    caption: 'Exchange Square 的金属标识与玻璃幕墙',
    orientation: 'landscape',
  },
  {
    src: '/demo/travel-20240813-9197.webp',
    alt: '街头骑着摩托车的荧光外套执勤警员',
    title: '街头执勤',
    caption: '街头执勤的骑行警员，荧光外套格外醒目',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20251027-3301.webp',
    alt: '蓝天中交错的电线与沿路住宅区',
    title: '天空与电线',
    caption: '电线在蓝天中交错，住宅区沿路展开',
    orientation: 'portrait',
  },
  {
    src: '/demo/travel-20251027-3305.webp',
    alt: '老屋前停放的复古摩托车与汽车',
    title: '老屋前的车',
    caption: '老屋前停着复古摩托车与汽车',
    orientation: 'landscape',
  },
  {
    src: '/demo/travel-20251027-3411.webp',
    alt: '蓝绿色海面上，冲浪者穿过一道浪',
    title: '一道浪',
    caption: '一道浪上，冲浪者穿过蓝绿色海面',
    orientation: 'landscape',
  },
]
