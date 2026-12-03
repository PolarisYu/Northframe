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
