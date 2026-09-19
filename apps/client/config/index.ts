import { defineConfig } from '@tarojs/cli'

export default defineConfig({
  projectName: 'paper-assistant',
  date: '2026-09-16',
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 1,
    828: 1.81 / 2,
  },
  sourceRoot: 'src',
  outputRoot: 'dist',
  framework: 'react',
    compiler: {
      type: 'webpack5',
      prebundle: {
        enable: false,
      },
    },
  mini: {},
  h5: {
    publicPath: '/',
  },
})
