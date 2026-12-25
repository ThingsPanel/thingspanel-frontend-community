import { widgets } from './catalog'

// Keep sample values on the new nodes. No commands, credentials, or live device bindings.
const devices = ['冷水机组 01', '空压机 03', '冷水机组 02', '新风机组 A', '循环泵 01', '排风机 02']
const historyConfig = {
  data: {
    deviceId: '',
    metricKeys: [],
    timeRange: 'last_1h',
    startTime: 0,
    endTime: 0,
    aggregationMode: 'auto',
    aggregationWindow: 'no_aggregate',
    aggregationFunction: 'avg',
    maxDataPoints: 1000,
    realtimeAppend: true
  },
  header: { show: true, title: '园区用电', fontSize: 16 },
  series: {},
  layout: { marginMode: 'auto', top: 40, right: 16, bottom: 16, left: 16 },
  style: {
    axisLabelColor: '',
    xAxisFontSize: 12,
    yAxisFontSize: 12,
    axisTitleColor: '',
    axisTitleFontSize: 12,
    legendColor: '',
    legendFontSize: 12,
    axisLineColor: '',
    gridLineColor: ''
  },
  xAxis: {
    show: true,
    title: '',
    timeFormat: 'auto',
    labelStrategy: 'count',
    labelCount: 5,
    labelInterval: '1h',
    labelRotation: 0,
    showTicks: false,
    showAxisLine: true,
    showGrid: false,
    zoom: true,
    pan: true,
    showDataZoom: false
  },
  yAxes: [
    {
      id: 'y0',
      title: '',
      unit: '',
      position: 'left',
      minMode: 'auto',
      min: 0,
      maxMode: 'auto',
      max: 100,
      tickMode: 'auto',
      splitNumber: 5,
      interval: 10,
      decimals: 2,
      showTicks: true,
      showAxisLine: true,
      showGrid: true
    }
  ],
  analysis: {
    statistics: [],
    thresholds: [],
    comparison: 'none',
    comparisonOffsetMs: 0,
    enableExport: false,
    nullHandling: 'break',
    interpolationMaxGapMs: 300000,
    tooltip: { show: true, trigger: 'axis', showTime: true, showUnit: true, crosshair: true, sort: 'series' },
    legend: { show: true, position: 'top', filterable: true, showStatistics: false }
  }
}
const stroke = { lineSymbol: true, baseColor: '' }
const inputs = { borderRadius: 4, fontSize: 14 }

export interface GalleryMedia {
  park: string
  gate: string
  model: string
}

export function sampleProps(key: number, media: GalleryMedia): Record<string, unknown> {
  switch (key) {
    case 14:
      return {
        title: '今日用电量',
        value: 18642,
        suffix: 'kWh',
        subtitle: '较昨日同期',
        trend: -4.8,
        precision: 0,
        icon: 'i-lucide:zap',
        iconSize: 24,
        iconPosition: 'topRight',
        valueFontSize: 32,
        sourceLabel: '园区总表',
        updateLabel: '16:30 更新',
        align: 'left',
        titleColor: '',
        valueColor: '',
        iconColor: '',
        iconBackgroundColor: ''
      }
    case 16:
      return {
        title: '冷水机组 02',
        zone: '',
        status: 'online',
        statusLabel: '在线',
        primaryLabel: '当前负载',
        primaryValue: 63.2,
        primaryUnit: '%',
        secondaryLabel: '出水温度',
        secondaryValue: 18.6,
        secondaryUnit: '℃',
        progress: 63,
        valueFontSize: 26,
        metaFontSize: 13
      }
    case 15:
      return { timeFontSize: 32, dateFontSize: 13, showSeconds: true, showDate: true }
    case 17:
      return { value: 68, showValue: true, unit: '%', borderRadius: 3 }
    case 6:
      return { text: '在线', tone: 'success', borderWidth: 0, shape: 'rounded', showAllStates: true }
    case 18:
      return { level: 'warning', outlined: true, useAlarmStatus: false, warningColor: '', latestWarningColor: '' }
    case 8:
      return {
        listMode: 'ordered',
        numberStyle: 'plain',
        rowGap: 6,
        itemsJson: JSON.stringify(
          ['一号厂房', '二号厂房', '办公楼', '生产辅楼', '研发中心'].map((left, i) => ({
            left,
            right: ['5,510', '4,557', '3,296', '2,983', '2,296'][i] + ' kWh',
            icon: ''
          }))
        )
      }
    case 9:
      return {
        columns: [
          { key: 'name', title: '设备名称', align: 'left' },
          { key: 'status', title: '运行状态', align: 'center' },
          { key: 'value', title: '负载', align: 'right' }
        ],
        data: devices.map((name, i) => ({
          name,
          status: ['在线', '严重', '告警', '离线', '维护', '在线'][i],
          value: ['78.5%', '96.3%', '63.2%', '—', '—', '51.2%'][i]
        })),
        headerFontSize: 13,
        bodyFontSize: 14,
        cellPadding: 8
      }
    case 10:
      return {
        pageSize: 5,
        headerFontSize: 13,
        bodyFontSize: 14,
        cellPadding: 8,
        columns: [
          { key: 'deviceName', title: '设备名称', align: 'left' },
          { key: 'isOnline', title: '运行状态', align: 'center' },
          { key: 'groupName', title: '设备分组', align: 'left' }
        ],
        demoRows: Array.from({ length: 24 }, (_, i) => ({
          deviceName: devices[i] || ['水泵', '风机', '电表', '水表'][i % 4] + ' ' + String(i + 1).padStart(2, '0'),
          isOnline: i % 6 !== 3,
          groupName: ['东区机房', '动力站', '西区机房', '办公楼', '动力站'][i % 5]
        }))
      }
    case 19:
      return {
        showSource: false,
        autoScroll: false,
        items: [
          { level: 'critical', title: '空压机 03 负载过高', detail: '96.3%，超过阈值 95%', time: '16:28' },
          { level: 'warning', title: '冷水机组 02 温度偏高', detail: '出水温度 18.6 ℃', time: '16:12' },
          { level: 'info', title: '配电柜 07 维护完成', detail: '已恢复在线', time: '15:54' }
        ]
      }
    case 20:
      return {
        chartTitle: '分区用电量',
        chartUnit: 'kWh',
        seriesName: '今日',
        showLegend: true,
        data: ['一厂', '二厂', '动力站', '办公楼', '公共区'].map((name, i) => ({
          name,
          value: [5510, 4557, 3296, 2983, 1500][i]
        }))
      }
    case 21:
      return {
        chartTitle: '用电负荷',
        chartUnit: 'kW',
        seriesName: '功率',
        showLegend: true,
        showArea: true,
        smooth: false,
        data: [
          400, 480, 420, 560, 460, 680, 640, 980, 880, 1480, 1560, 1320, 1640, 1500, 980, 840, 1000, 1580, 1720, 1420,
          1760, 1800, 1500, 1300, 1440
        ].map((value, i) => ({
          value,
          name: String(Math.floor((i * 40) / 60)).padStart(2, '0') + ':' + String((i * 40) % 60).padStart(2, '0')
        }))
      }
    case 23:
      return {
        config: structuredClone(historyConfig),
        previewSeries: [
          {
            name: '总负荷',
            values: [
              630, 700, 640, 740, 840, 1070, 980, 1050, 1020, 940, 1030, 1130, 1240, 1170, 1280, 1330, 1470, 1440, 1510,
              1370, 1230, 1120, 1160, 1090, 930, 1030, 1110, 1340, 1300, 1520, 1550, 1620, 1520, 1670, 1570, 1490, 1530,
              1550, 1390, 1350, 1270, 1380, 1440, 1540, 1580, 1600, 1490, 1450, 1360, 1450, 1520
            ]
          },
          {
            name: '光伏',
            values: [
              220, 300, 320, 390, 410, 440, 360, 320, 250, 190, 230, 300, 380, 420, 530, 570, 620, 590, 550, 450, 360,
              280, 280, 250, 260, 350, 460, 550, 550, 610, 590, 560, 470, 470, 410, 370, 400, 460, 470, 510, 530, 560,
              560, 560, 520, 460, 390, 350, 350, 420, 490
            ]
          }
        ]
      }
    case 22:
      return {
        showLegend: true,
        isDoughnut: true,
        data: [
          { name: '正常在线', value: 68 },
          { name: '离线', value: 18 },
          { name: '在线告警', value: 14 }
        ]
      }
    case 24:
      return {
        unit: '%',
        min: 0,
        max: 100,
        data: [{ name: '需量利用率', value: 64 }],
        showAxisTicks: false,
        showSplitLines: false,
        showAxisLabels: true,
        axisLabelFontSize: 12,
        splitNumber: 5
      }
    case 5:
      return {
        title: '交接说明',
        subtitle: '东区机房　·　白班',
        showSubtitle: true,
        body: '冷水机组 02 出水温度已达 18.6 ℃，高于上限 3.1 ℃。请在交班前复核现场读数、检查冷却水流量，并在巡检表中记录处理结果。',
        fillColor: 'auto',
        borderColor: 'auto',
        shadowEnabled: false,
        cornerRadius: null,
        paddingSize: null
      }
    case 34:
      return { ...inputs, label: '查看详情' }
    case 35:
      return { ...inputs, label: '', placeholder: '输入设备名称' }
    case 36:
      return {
        ...inputs,
        label: '设备状态',
        placeholder: '设备状态',
        options: JSON.stringify([
          { label: '在线', value: 'online' },
          { label: '离线', value: 'offline' },
          { label: '告警', value: 'warning' }
        ])
      }
    case 37:
      return {
        compactTrigger: true,
        showPresets: true,
        fontSize: 14,
        startTime: '2026-12-19T00:00',
        endTime: '2026-12-25T23:59'
      }
    case 38:
      return { label: '预警温度', value: 35, unit: '℃', min: -20, max: 80 }
    case 39:
      return { label: '告警通知', value: true, onColor: '', offColor: '' }
    case 40:
      return { ...inputs, value: true, onLabel: '开启', offLabel: '关闭', onColor: '', offColor: '' }
    case 42:
      return {
        showTitle: false,
        iconSize: 32,
        itemPadding: 8,
        textColor: '',
        descriptionColor: '',
        dividerColor: '',
        hoverColor: '',
        items: [
          {
            id: 'ai-chat',
            title: '智能问答',
            description: '查询配置、接入和使用问题',
            icon: 'bot',
            iconColor: '',
            iconBackgroundColor: '',
            url: 'https://aichat.thingspanel.cn/',
            target: '_blank',
            disabled: false
          },
          {
            id: 'docs',
            title: '官方文档',
            description: '快速开始和操作手册',
            icon: 'book-open',
            iconColor: '',
            iconBackgroundColor: '',
            url: 'https://docs.thingspanel.cn/zh-Hans/',
            target: '_blank',
            disabled: false
          },
          {
            id: 'open-source',
            title: '开源项目',
            description: '查看源码、提交问题和参与贡献',
            icon: 'github',
            iconColor: '',
            iconBackgroundColor: '',
            url: 'https://github.com/ThingsPanel/thingsvis',
            target: '_blank',
            disabled: false
          }
        ]
      }
    case 25:
      return { dataUrl: media.park, objectFit: 'cover', cornerRadius: 4 }
    case 26:
      return { src: '', autoplay: false, examplePoster: media.park }
    case 27:
      return {
        src: '',
        title: '园区简报',
        showHeader: true,
        examplePoster: media.park,
        exampleHeading: '东门设备巡检安排',
        exampleText: '今日 18 点开始巡检，请提前核对门禁电量和网络连接。'
      }
    case 28:
      return { modelUrl: '', examplePoster: media.model }
    case 29:
      return { deviceSerial: '', accessToken: '', examplePoster: media.gate }
    case 52:
      return { title: '东门 · 01', streamUrl: '', autoplay: false, examplePoster: media.gate }
    case 12:
      return { preset: 'frosted', tintColor: 'var(--w-primary)', tintStrength: 0.55 }
    case 7:
      return {
        text: '园区运行总览',
        textAlign: 'center',
        verticalAlign: 'middle',
        fontSize: 21,
        fontWeight: '600',
        fitWidth: true,
        resizeMode: 'fixed',
        fontFamily: 'var(--w-font, sans-serif)'
      }
    case 13:
      return { iconName: 'activity', color: 'var(--w-primary)' }
    case 1:
      return { fill: 'var(--w-selected, #eef0ff)' }
    case 2:
    case 4:
      return { fill: 'var(--w-primary, #5b5bd6)' }
    case 30:
      return { useThemeColor: true, lineWidth: 2, cornerLength: 18, glowIntensity: 0 }
    case 31:
      return { useThemeColor: true, borderWidth: 1, glowWidth: 2, glowIntensity: 0.5 }
    case 32:
      return { useThemeColor: true, borderWidth: 1, glowEnabled: false, backgroundColor: 'var(--w-hover)' }
    case 33:
      return { variant: 'dot-chain', useThemeColor: true }
    case 3:
      return { stroke: 'var(--w-text-secondary, #60646c)', strokeWidth: 1 }
    case 43:
      return {
        exampleCenter: [31.2304, 121.4737],
        lat: 31.2304,
        lng: 121.4737,
        zoom: 16,
        showMarker: true,
        markerTitle: '东门 · 01'
      }
    case 44:
      return { ...stroke, unit: 'm³/h', value: 24, liquidColor: '', showValue: true }
    case 45:
      return { lineSymbol: true, unit: 'MPa', value: 0.4, min: 0, max: 0.6, dialColor: '', pointerColor: '' }
    case 46:
      return { lineSymbol: true, maxMeters: 3, level: 1.5, tankColor: '', liquidColor: '', lowColor: '', highColor: '' }
    case 47:
      return {
        strokeWidth: 8,
        pipeBackground: 'var(--w-primary)',
        pipeColor: 'var(--w-surface)',
        flowColor: 'var(--w-primary)',
        flowEnabled: true,
        flowLength: 8,
        flowSpacing: 20
      }
    case 48:
      return { lineSymbol: true, isOpen: true, openColor: '', closedColor: '' }
    case 49:
      return { ...stroke, isRunning: true }
    case 50:
      return { ...stroke, isRunning: true, rpm: 1480 }
    case 51:
      return {
        selectedIconId: 'custom',
        svgContent:
          '<svg viewBox="0 0 64 64" width="100%" height="100%" stroke="var(--w-primary)" stroke-width="2.5" fill="var(--w-selected)" stroke-linejoin="round"><path d="M32 3L58 17V47L32 61L6 47V17Z"/><path d="M6 17L32 32L58 17M32 32V61" fill="none"/></svg>',
        animateEnabled: false
      }
    default:
      throw new Error('未配置组件 ' + widgets[key]?.id)
  }
}
