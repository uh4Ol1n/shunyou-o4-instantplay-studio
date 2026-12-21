(function (global) {
  "use strict";

  var root = global.OOTDApp = global.OOTDApp || {};

  var CATALOG_ITEMS = [
    {
      itemId: "C001",
      nameZh: "燕麦色法式碎花连衣裙",
      nameEn: "Oatmeal French Floral Midi Dress",
      category: "女装",
      priceUsd: 20.99,
      origPriceUsd: 25.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·法式碎花连衣裙·平铺正面图，户外街景",
      tags: ["通勤", "约会", "春夏", "高评分", "限时低价"],
      rating: 4.8
    },
    {
      itemId: "C002",
      nameZh: "酒红高腰阔腿西装裤",
      nameEn: "Burgundy High-Waist Wide-Leg Trousers",
      category: "女装",
      priceUsd: 22.99,
      origPriceUsd: 29.99,
      color: "酒红",
      imagePlaceholder: "【占位图】酒红·高腰阔腿西装裤·场景图，居家场景",
      tags: ["通勤", "显瘦", "四季", "小众设计"],
      rating: 3.9
    },
    {
      itemId: "C003",
      nameZh: "燕麦色针织开衫",
      nameEn: "Oatmeal Knit Cardigan",
      category: "女装",
      priceUsd: 18.99,
      origPriceUsd: 28.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·针织开衫·模特上身正面图，居家场景",
      tags: ["叠穿", "秋冬", "百搭", "可机洗"],
      rating: 4.0
    },
    {
      itemId: "C004",
      nameZh: "墨绿缎面衬衫",
      nameEn: "Forest Green Satin Button-Up Shirt",
      category: "女装",
      priceUsd: 23.99,
      origPriceUsd: 28.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·缎面衬衫·场景图，居家场景",
      tags: ["通勤", "派对", "四季", "送礼推荐", "大促爆款"],
      rating: 4.0
    },
    {
      itemId: "C005",
      nameZh: "薰衣草紫长袖针织连衣裙",
      nameEn: "Lavender Long-Sleeve Knit Maxi Dress",
      category: "女装",
      priceUsd: 29.99,
      origPriceUsd: 35.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·长袖针织连衣裙·平铺正面图，纯白背景",
      tags: ["长款", "秋冬", "宽松", "限时低价"],
      rating: 4.7
    },
    {
      itemId: "C006",
      nameZh: "墨绿百褶半身长裙",
      nameEn: "Forest Green Pleated Maxi Skirt",
      category: "女装",
      priceUsd: 17.99,
      origPriceUsd: 26.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·百褶半身长裙·细节特写，户外街景",
      tags: ["长款", "通勤", "四季", "大促爆款"],
      rating: 4.7
    },
    {
      itemId: "C007",
      nameZh: "藏青短款羽绒服",
      nameEn: "Navy Cropped Puffer Jacket",
      category: "女装",
      priceUsd: 54.99,
      origPriceUsd: 65.99,
      color: "藏青",
      imagePlaceholder: "【占位图】藏青·短款羽绒服·模特上身正面图，节日布景",
      tags: ["保暖", "秋冬", "出行", "小众设计", "新品"],
      rating: 4.6
    },
    {
      itemId: "C008",
      nameZh: "焦糖亮片派对上衣",
      nameEn: "Caramel Sequin Party Top",
      category: "女装",
      priceUsd: 16.99,
      origPriceUsd: 22.99,
      color: "焦糖",
      imagePlaceholder: "【占位图】焦糖·亮片派对上衣·细节特写，户外街景",
      tags: ["派对", "节日", "夜晚", "可机洗", "限时低价"],
      rating: 4.1
    },
    {
      itemId: "C009",
      nameZh: "藏青亚麻度假套装",
      nameEn: "Navy Linen Vacation Set",
      category: "女装",
      priceUsd: 27.99,
      origPriceUsd: 41.99,
      color: "藏青",
      imagePlaceholder: "【占位图】藏青·亚麻度假套装·模特上身正面图，纯白背景",
      tags: ["度假", "海边", "春夏", "大促爆款", "送礼推荐"],
      rating: 4.4
    },
    {
      itemId: "C010",
      nameZh: "浅粉羊毛混纺大衣",
      nameEn: "Blush Wool-Blend Long Coat",
      category: "女装",
      priceUsd: 48.99,
      origPriceUsd: 73.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·羊毛混纺大衣·平铺正面图，居家场景",
      tags: ["通勤", "秋冬", "质感", "小众设计"],
      rating: 4.9
    },
    {
      itemId: "C011",
      nameZh: "墨绿重磅纯棉T恤",
      nameEn: "Forest Green Heavyweight Cotton Tee",
      category: "男装",
      priceUsd: 11.99,
      origPriceUsd: 14.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·重磅纯棉T恤·细节特写，纯白背景",
      tags: ["百搭", "基础款", "四季", "新品"],
      rating: 3.9
    },
    {
      itemId: "C012",
      nameZh: "藏青工装束脚裤",
      nameEn: "Navy Cargo Jogger Pants",
      category: "男装",
      priceUsd: 18.99,
      origPriceUsd: 18.99,
      color: "藏青",
      imagePlaceholder: "【占位图】藏青·工装束脚裤·平铺正面图，户外街景",
      tags: ["街头", "出行", "四季", "小众设计"],
      rating: 4.1
    },
    {
      itemId: "C013",
      nameZh: "雾霾蓝牛津纺衬衫",
      nameEn: "Dusty Blue Oxford Shirt",
      category: "男装",
      priceUsd: 17.99,
      origPriceUsd: 23.99,
      color: "雾霾蓝",
      imagePlaceholder: "【占位图】雾霾蓝·牛津纺衬衫·平铺正面图，节日布景",
      tags: ["通勤", "商务休闲", "四季", "大促爆款"],
      rating: 4.3
    },
    {
      itemId: "C014",
      nameZh: "藏青连帽卫衣",
      nameEn: "Navy Pullover Hoodie",
      category: "男装",
      priceUsd: 17.99,
      origPriceUsd: 21.99,
      color: "藏青",
      imagePlaceholder: "【占位图】藏青·连帽卫衣·平铺正面图，浅米色背景",
      tags: ["街头", "秋冬", "百搭", "高评分"],
      rating: 4.8
    },
    {
      itemId: "C015",
      nameZh: "燕麦色轻薄夹克",
      nameEn: "Oatmeal Lightweight Bomber Jacket",
      category: "男装",
      priceUsd: 27.99,
      origPriceUsd: 36.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·轻薄夹克·平铺正面图，居家场景",
      tags: ["出行", "春秋", "街头", "可机洗", "新品"],
      rating: 3.8
    },
    {
      itemId: "C016",
      nameZh: "焦糖直筒牛仔裤",
      nameEn: "Caramel Straight-Fit Jeans",
      category: "男装",
      priceUsd: 26.99,
      origPriceUsd: 40.99,
      color: "焦糖",
      imagePlaceholder: "【占位图】焦糖·直筒牛仔裤·场景图，节日布景",
      tags: ["百搭", "四季", "基础款", "送礼推荐"],
      rating: 4.9
    },
    {
      itemId: "C017",
      nameZh: "浅粉宽松亚麻衬衫",
      nameEn: "Blush Relaxed Linen Shirt",
      category: "男装",
      priceUsd: 30.99,
      origPriceUsd: 40.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·宽松亚麻衬衫·平铺正面图，户外街景",
      tags: ["度假", "宽松", "春夏", "大促爆款"],
      rating: 3.9
    },
    {
      itemId: "C018",
      nameZh: "象牙白针织Polo衫",
      nameEn: "Ivory Knit Polo Shirt",
      category: "男装",
      priceUsd: 22.99,
      origPriceUsd: 29.99,
      color: "象牙白",
      imagePlaceholder: "【占位图】象牙白·针织Polo衫·场景图，节日布景",
      tags: ["商务休闲", "春夏", "质感", "送礼推荐"],
      rating: 4.0
    },
    {
      itemId: "C019",
      nameZh: "墨绿卡通印花睡衣套装",
      nameEn: "Forest Green Cartoon Print Pajama Set",
      category: "童装",
      priceUsd: 9.99,
      origPriceUsd: 12.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·卡通印花睡衣套装·平铺正面图，纯白背景",
      tags: ["居家", "亲子", "四季", "限时低价", "可机洗"],
      rating: 4.1
    },
    {
      itemId: "C020",
      nameZh: "焦糖儿童防风外套",
      nameEn: "Caramel Kids Windbreaker",
      category: "童装",
      priceUsd: 25.99,
      origPriceUsd: 25.99,
      color: "焦糖",
      imagePlaceholder: "【占位图】焦糖·儿童防风外套·场景图，纯白背景",
      tags: ["出行", "春秋", "户外", "新品", "高评分"],
      rating: 4.9
    },
    {
      itemId: "C021",
      nameZh: "燕麦色女童纱裙",
      nameEn: "Oatmeal Girls Tulle Dress",
      category: "童装",
      priceUsd: 20.99,
      origPriceUsd: 31.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·女童纱裙·平铺正面图，居家场景",
      tags: ["节日", "派对", "春夏", "送礼推荐", "可机洗"],
      rating: 4.0
    },
    {
      itemId: "C022",
      nameZh: "薰衣草紫男童卫衣套装",
      nameEn: "Lavender Boys Hoodie Set",
      category: "童装",
      priceUsd: 18.99,
      origPriceUsd: 24.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·男童卫衣套装·场景图，户外街景",
      tags: ["校园", "秋冬", "百搭", "热卖"],
      rating: 3.8
    },
    {
      itemId: "C023",
      nameZh: "黑色婴儿连体衣三件装",
      nameEn: "Black Baby Bodysuit 3-Pack",
      category: "童装",
      priceUsd: 15.99,
      origPriceUsd: 15.99,
      color: "黑色",
      imagePlaceholder: "【占位图】黑色·婴儿连体衣三件装·细节特写，节日布景",
      tags: ["新生儿", "纯棉", "四季", "高评分", "新品"],
      rating: 4.7
    },
    {
      itemId: "C024",
      nameZh: "浅粉亲子节日毛衣",
      nameEn: "Blush Family Holiday Sweater",
      category: "童装",
      priceUsd: 19.99,
      origPriceUsd: 29.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·亲子节日毛衣·平铺正面图，浅米色背景",
      tags: ["亲子", "节日", "秋冬", "新品"],
      rating: 3.8
    },
    {
      itemId: "C025",
      nameZh: "浅灰厚底休闲运动鞋",
      nameEn: "Light Grey Chunky Casual Sneakers",
      category: "鞋履",
      priceUsd: 37.99,
      origPriceUsd: 45.99,
      color: "浅灰",
      imagePlaceholder: "【占位图】浅灰·厚底休闲运动鞋·细节特写，户外街景",
      tags: ["增高", "百搭", "四季", "热卖", "小众设计"],
      rating: 4.1
    },
    {
      itemId: "C026",
      nameZh: "燕麦色尖头低跟单鞋",
      nameEn: "Oatmeal Pointed Kitten-Heel Pumps",
      category: "鞋履",
      priceUsd: 26.99,
      origPriceUsd: 35.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·尖头低跟单鞋·平铺正面图，节日布景",
      tags: ["通勤", "约会", "四季", "新品", "限时低价"],
      rating: 3.9
    },
    {
      itemId: "C027",
      nameZh: "浅粉毛绒居家拖鞋",
      nameEn: "Blush Fluffy House Slippers",
      category: "鞋履",
      priceUsd: 10.99,
      origPriceUsd: 13.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·毛绒居家拖鞋·场景图，纯白背景",
      tags: ["居家", "秋冬", "舒适", "送礼推荐"],
      rating: 4.7
    },
    {
      itemId: "C028",
      nameZh: "浅粉切尔西短靴",
      nameEn: "Blush Chelsea Ankle Boots",
      category: "鞋履",
      priceUsd: 38.99,
      origPriceUsd: 38.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·切尔西短靴·平铺正面图，节日布景",
      tags: ["秋冬", "通勤", "百搭", "小众设计", "送礼推荐"],
      rating: 4.2
    },
    {
      itemId: "C029",
      nameZh: "薰衣草紫编织平底凉鞋",
      nameEn: "Lavender Woven Flat Sandals",
      category: "鞋履",
      priceUsd: 16.99,
      origPriceUsd: 20.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·编织平底凉鞋·细节特写，居家场景",
      tags: ["度假", "春夏", "海边", "新品", "大促爆款"],
      rating: 4.3
    },
    {
      itemId: "C030",
      nameZh: "浅灰透气跑步鞋",
      nameEn: "Light Grey Breathable Running Shoes",
      category: "鞋履",
      priceUsd: 29.99,
      origPriceUsd: 44.99,
      color: "浅灰",
      imagePlaceholder: "【占位图】浅灰·透气跑步鞋·模特上身正面图，纯白背景",
      tags: ["运动", "透气", "四季", "限时低价", "大促爆款"],
      rating: 4.9
    },
    {
      itemId: "C031",
      nameZh: "酒红大容量托特包",
      nameEn: "Burgundy Oversized Tote Bag",
      category: "箱包配饰",
      priceUsd: 14.99,
      origPriceUsd: 22.99,
      color: "酒红",
      imagePlaceholder: "【占位图】酒红·大容量托特包·细节特写，浅米色背景",
      tags: ["通勤", "大容量", "百搭", "限时低价", "可机洗"],
      rating: 4.5
    },
    {
      itemId: "C032",
      nameZh: "芥末黄链条斜挎小包",
      nameEn: "Mustard Chain Crossbody Bag",
      category: "箱包配饰",
      priceUsd: 17.99,
      origPriceUsd: 17.99,
      color: "芥末黄",
      imagePlaceholder: "【占位图】芥末黄·链条斜挎小包·细节特写，纯白背景",
      tags: ["约会", "派对", "百搭", "高评分", "大促爆款"],
      rating: 4.8
    },
    {
      itemId: "C033",
      nameZh: "墨绿真丝质感方巾",
      nameEn: "Forest Green Satin Square Scarf",
      category: "箱包配饰",
      priceUsd: 9.99,
      origPriceUsd: 11.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·真丝质感方巾·细节特写，户外街景",
      tags: ["点缀", "节日", "四季", "大促爆款", "可机洗"],
      rating: 4.5
    },
    {
      itemId: "C034",
      nameZh: "藏青印花长围巾",
      nameEn: "Navy Printed Long Scarf",
      category: "箱包配饰",
      priceUsd: 10.99,
      origPriceUsd: 10.99,
      color: "藏青",
      imagePlaceholder: "【占位图】藏青·印花长围巾·模特上身正面图，户外街景",
      tags: ["秋冬", "保暖", "百搭", "可机洗", "小众设计"],
      rating: 4.1
    },
    {
      itemId: "C035",
      nameZh: "薰衣草紫极简金属手表",
      nameEn: "Lavender Minimalist Metal Watch",
      category: "箱包配饰",
      priceUsd: 23.99,
      origPriceUsd: 28.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·极简金属手表·模特上身正面图，节日布景",
      tags: ["送礼", "通勤", "质感", "高评分"],
      rating: 4.3
    },
    {
      itemId: "C036",
      nameZh: "墨绿珍珠耳环套装",
      nameEn: "Forest Green Faux Pearl Earring Set",
      category: "箱包配饰",
      priceUsd: 4.99,
      origPriceUsd: 6.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·珍珠耳环套装·平铺正面图，居家场景",
      tags: ["送礼", "约会", "点缀", "新品"],
      rating: 4.7
    },
    {
      itemId: "C037",
      nameZh: "墨绿登机行李箱",
      nameEn: "Forest Green Carry-On Suitcase",
      category: "箱包配饰",
      priceUsd: 48.99,
      origPriceUsd: 63.99,
      color: "墨绿",
      imagePlaceholder: "【占位图】墨绿·登机行李箱·细节特写，户外街景",
      tags: ["出行", "大促爆款", "耐用", "小众设计", "万向轮"],
      rating: 4.6
    },
    {
      itemId: "C038",
      nameZh: "浅灰针织毛线帽",
      nameEn: "Light Grey Ribbed Beanie",
      category: "箱包配饰",
      priceUsd: 4.99,
      origPriceUsd: 5.99,
      color: "浅灰",
      imagePlaceholder: "【占位图】浅灰·针织毛线帽·细节特写，纯白背景",
      tags: ["秋冬", "保暖", "百搭", "送礼推荐", "热卖"],
      rating: 4.5
    },
    {
      itemId: "C039",
      nameZh: "浅灰高腰瑜伽裤",
      nameEn: "Light Grey High-Rise Yoga Leggings",
      category: "运动户外",
      priceUsd: 17.99,
      origPriceUsd: 21.99,
      color: "浅灰",
      imagePlaceholder: "【占位图】浅灰·高腰瑜伽裤·平铺正面图，户外街景",
      tags: ["运动", "显瘦", "四季", "新品"],
      rating: 4.3
    },
    {
      itemId: "C040",
      nameZh: "薰衣草紫速干运动T恤",
      nameEn: "Lavender Quick-Dry Training Tee",
      category: "运动户外",
      priceUsd: 15.99,
      origPriceUsd: 15.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·速干运动T恤·模特上身正面图，纯白背景",
      tags: ["运动", "透气", "春夏", "小众设计"],
      rating: 4.7
    },
    {
      itemId: "C041",
      nameZh: "芥末黄防晒皮肤衣",
      nameEn: "Mustard UV Protection Jacket",
      category: "运动户外",
      priceUsd: 19.99,
      origPriceUsd: 19.99,
      color: "芥末黄",
      imagePlaceholder: "【占位图】芥末黄·防晒皮肤衣·场景图，浅米色背景",
      tags: ["户外", "防晒", "春夏", "送礼推荐", "小众设计"],
      rating: 4.2
    },
    {
      itemId: "C042",
      nameZh: "薰衣草紫运动文胸",
      nameEn: "Lavender Supportive Sports Bra",
      category: "运动户外",
      priceUsd: 11.99,
      origPriceUsd: 11.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·运动文胸·平铺正面图，户外街景",
      tags: ["运动", "健身", "四季", "高评分"],
      rating: 4.7
    },
    {
      itemId: "C043",
      nameZh: "酒红折叠露营椅",
      nameEn: "Burgundy Foldable Camping Chair",
      category: "运动户外",
      priceUsd: 24.99,
      origPriceUsd: 37.99,
      color: "酒红",
      imagePlaceholder: "【占位图】酒红·折叠露营椅·场景图，户外街景",
      tags: ["户外", "露营", "便携", "大促爆款"],
      rating: 4.7
    },
    {
      itemId: "C044",
      nameZh: "燕麦色保温运动水杯",
      nameEn: "Oatmeal Insulated Sports Bottle",
      category: "运动户外",
      priceUsd: 9.99,
      origPriceUsd: 9.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·保温运动水杯·场景图，居家场景",
      tags: ["运动", "户外", "送礼", "大促爆款"],
      rating: 4.4
    },
    {
      itemId: "C045",
      nameZh: "薰衣草紫水洗棉四件套",
      nameEn: "Lavender Washed Cotton Bedding Set",
      category: "家纺",
      priceUsd: 35.99,
      origPriceUsd: 53.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·水洗棉四件套·细节特写，节日布景",
      tags: ["卧室", "焕新", "四季", "新品"],
      rating: 4.5
    },
    {
      itemId: "C046",
      nameZh: "酒红珊瑚绒浴袍",
      nameEn: "Burgundy Plush Fleece Bathrobe",
      category: "家纺",
      priceUsd: 20.99,
      origPriceUsd: 25.99,
      color: "酒红",
      imagePlaceholder: "【占位图】酒红·珊瑚绒浴袍·模特上身正面图，浅米色背景",
      tags: ["居家", "秋冬", "舒适", "送礼推荐", "热卖"],
      rating: 4.9
    },
    {
      itemId: "C047",
      nameZh: "象牙白针织沙发盖毯",
      nameEn: "Ivory Knit Throw Blanket",
      category: "家纺",
      priceUsd: 17.99,
      origPriceUsd: 23.99,
      color: "象牙白",
      imagePlaceholder: "【占位图】象牙白·针织沙发盖毯·场景图，纯白背景",
      tags: ["客厅", "秋冬", "焕新", "新品"],
      rating: 4.8
    },
    {
      itemId: "C048",
      nameZh: "浅粉遮光窗帘",
      nameEn: "Blush Blackout Curtain Panels",
      category: "家纺",
      priceUsd: 24.99,
      origPriceUsd: 37.99,
      color: "浅粉",
      imagePlaceholder: "【占位图】浅粉·遮光窗帘·场景图，居家场景",
      tags: ["卧室", "焕新", "遮光", "大促爆款", "热卖"],
      rating: 4.5
    },
    {
      itemId: "C049",
      nameZh: "焦糖记忆棉抱枕",
      nameEn: "Caramel Memory Foam Cushion",
      category: "家纺",
      priceUsd: 9.99,
      origPriceUsd: 14.99,
      color: "焦糖",
      imagePlaceholder: "【占位图】焦糖·记忆棉抱枕·场景图，节日布景",
      tags: ["客厅", "舒适", "焕新", "限时低价", "新品"],
      rating: 4.1
    },
    {
      itemId: "C050",
      nameZh: "象牙白吸水速干浴巾",
      nameEn: "Ivory Quick-Dry Bath Towel",
      category: "家纺",
      priceUsd: 7.99,
      origPriceUsd: 9.99,
      color: "象牙白",
      imagePlaceholder: "【占位图】象牙白·吸水速干浴巾·场景图，居家场景",
      tags: ["浴室", "纯棉", "四季", "限时低价"],
      rating: 4.5
    },
    {
      itemId: "C051",
      nameZh: "燕麦色可折叠收纳箱",
      nameEn: "Oatmeal Collapsible Storage Box",
      category: "家居收纳",
      priceUsd: 13.99,
      origPriceUsd: 16.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·可折叠收纳箱·平铺正面图，节日布景",
      tags: ["收纳", "卧室", "大促爆款", "新品", "限时低价"],
      rating: 4.2
    },
    {
      itemId: "C052",
      nameZh: "黑色桌面收纳架",
      nameEn: "Black Desktop Organizer",
      category: "家居收纳",
      priceUsd: 12.99,
      origPriceUsd: 16.99,
      color: "黑色",
      imagePlaceholder: "【占位图】黑色·桌面收纳架·平铺正面图，户外街景",
      tags: ["书房", "收纳", "通勤", "大促爆款", "高评分"],
      rating: 4.2
    },
    {
      itemId: "C053",
      nameZh: "雾霾蓝衣柜分层挂袋",
      nameEn: "Dusty Blue Hanging Closet Organizer",
      category: "家居收纳",
      priceUsd: 10.99,
      origPriceUsd: 14.99,
      color: "雾霾蓝",
      imagePlaceholder: "【占位图】雾霾蓝·衣柜分层挂袋·场景图，纯白背景",
      tags: ["收纳", "卧室", "焕新", "大促爆款"],
      rating: 4.8
    },
    {
      itemId: "C054",
      nameZh: "燕麦色透明化妆品收纳盒",
      nameEn: "Oatmeal Clear Makeup Organizer",
      category: "家居收纳",
      priceUsd: 9.99,
      origPriceUsd: 9.99,
      color: "燕麦色",
      imagePlaceholder: "【占位图】燕麦色·透明化妆品收纳盒·场景图，居家场景",
      tags: ["收纳", "浴室", "送礼", "高评分", "热卖"],
      rating: 4.7
    },
    {
      itemId: "C055",
      nameZh: "黑色陶瓷马克杯两件装",
      nameEn: "Black Ceramic Mug 2-Pack",
      category: "厨房餐具",
      priceUsd: 12.99,
      origPriceUsd: 16.99,
      color: "黑色",
      imagePlaceholder: "【占位图】黑色·陶瓷马克杯两件装·场景图，浅米色背景",
      tags: ["送礼", "厨房", "节日", "限时低价", "大促爆款"],
      rating: 4.7
    },
    {
      itemId: "C056",
      nameZh: "芥末黄耐热硅胶餐垫",
      nameEn: "Mustard Heat-Resistant Silicone Mat",
      category: "厨房餐具",
      priceUsd: 8.99,
      origPriceUsd: 11.99,
      color: "芥末黄",
      imagePlaceholder: "【占位图】芥末黄·耐热硅胶餐垫·平铺正面图，节日布景",
      tags: ["厨房", "餐桌", "焕新", "可机洗", "新品"],
      rating: 3.9
    },
    {
      itemId: "C057",
      nameZh: "芥末黄节日图案餐盘套装",
      nameEn: "Mustard Festive Dinner Plate Set",
      category: "厨房餐具",
      priceUsd: 27.99,
      origPriceUsd: 36.99,
      color: "芥末黄",
      imagePlaceholder: "【占位图】芥末黄·节日图案餐盘套装·场景图，纯白背景",
      tags: ["节日", "餐桌", "送礼", "小众设计"],
      rating: 4.1
    },
    {
      itemId: "C058",
      nameZh: "薰衣草紫玻璃密封储物罐",
      nameEn: "Lavender Glass Storage Jar Set",
      category: "厨房餐具",
      priceUsd: 12.99,
      origPriceUsd: 15.99,
      color: "薰衣草紫",
      imagePlaceholder: "【占位图】薰衣草紫·玻璃密封储物罐·场景图，节日布景",
      tags: ["厨房", "收纳", "四季", "小众设计", "热卖"],
      rating: 3.9
    },
    {
      itemId: "C059",
      nameZh: "酒红无火香薰蜡烛",
      nameEn: "Burgundy Flameless Scented Candle",
      category: "家居装饰",
      priceUsd: 14.99,
      origPriceUsd: 19.99,
      color: "酒红",
      imagePlaceholder: "【占位图】酒红·无火香薰蜡烛·细节特写，居家场景",
      tags: ["氛围", "节日", "送礼", "大促爆款"],
      rating: 4.8
    },
    {
      itemId: "C060",
      nameZh: "雾霾蓝LED 星星灯串",
      nameEn: "Dusty Blue LED Star String Lights",
      category: "家居装饰",
      priceUsd: 6.99,
      origPriceUsd: 6.99,
      color: "雾霾蓝",
      imagePlaceholder: "【占位图】雾霾蓝·LED 星星灯串·平铺正面图，节日布景",
      tags: ["氛围", "节日", "卧室", "小众设计"],
      rating: 3.9
    }
  ];

  var OUTFIT_SETS = [
    {
      setId: "SET_01",
      title: "黑五派对焦点装",
      styleTag: "派对 / 夜晚 / 限时低价",
      itemIds: ["C008", "C006"],
      slots: { top: "C008", bottom: "C006" },
      origTotalUsd: 49.98,
      promoTotalUsd: 34.98,
      matchHint: "焦糖亮片碰撞墨绿百褶，派对氛围直接拉满"
    },
    {
      setId: "SET_02",
      title: "摩登通勤气场装",
      styleTag: "通勤 / 显瘦 / 爆款",
      itemIds: ["C004", "C002"],
      slots: { top: "C004", bottom: "C002" },
      origTotalUsd: 58.98,
      promoTotalUsd: 46.98,
      matchHint: "墨绿缎面光泽搭配酒红高腰西装裤，复古显瘦"
    },
    {
      setId: "SET_03",
      title: "法式约会叠穿装",
      styleTag: "约会 / 质感 / 高评分",
      itemIds: ["C001", "C010"],
      slots: { dress: "C001", outerwear: "C010" },
      origTotalUsd: 99.98,
      promoTotalUsd: 69.98,
      matchHint: "燕麦色碎花长裙叠穿浅粉羊毛大衣，温柔又保暖"
    },
    {
      setId: "SET_04",
      title: "温柔针织冬日装",
      styleTag: "秋冬 / 叠穿 / 宽松",
      itemIds: ["C005", "C003"],
      slots: { dress: "C005", outerwear: "C003" },
      origTotalUsd: 64.98,
      promoTotalUsd: 48.98,
      matchHint: "薰衣草紫针织长裙外搭燕麦开衫，软糯氛围感"
    },
    {
      setId: "SET_05",
      title: "松弛街头复古装",
      styleTag: "街头 / 百搭 / 高评分",
      itemIds: ["C014", "C016"],
      slots: { top: "C014", bottom: "C016" },
      origTotalUsd: 62.98,
      promoTotalUsd: 44.98,
      matchHint: "藏青连帽卫衣配焦糖直筒牛仔裤，经典美式休闲"
    },
    {
      setId: "SET_06",
      title: "轻商务质感通勤装",
      styleTag: "商务休闲 / 出行 / 爆款",
      itemIds: ["C013", "C012"],
      slots: { top: "C013", bottom: "C012" },
      origTotalUsd: 42.98,
      promoTotalUsd: 36.98,
      matchHint: "雾霾蓝牛津衬衫搭藏青束脚工装裤，利落不拘束"
    },
    {
      setId: "SET_07",
      title: "活力轻户外三层搭",
      styleTag: "运动 / 春夏 / 防晒",
      itemIds: ["C040", "C039", "C041"],
      slots: { top: "C040", bottom: "C039", outerwear: "C041" },
      origTotalUsd: 57.97,
      promoTotalUsd: 53.97,
      matchHint: "薰衣草紫速干衣+浅灰瑜伽裤，叠穿芥末黄防晒衣"
    }
  ];

  var SUPPLEMENTAL_ITEMS = [
    {
      itemId: "C061",
      nameZh: "象牙白垂感休闲长裤",
      nameEn: "Ivory Drape Casual Trousers",
      category: "女装",
      priceUsd: 23.99,
      origPriceUsd: 32.99,
      color: "象牙白",
      slot: "bottom",
      silhouette: "trousers",
      imagePlaceholder: "【占位图】象牙白·垂感休闲长裤·平铺正面图，纯白背景",
      tags: ["通勤", "百搭", "四季"],
      rating: 4.7
    },
    {
      itemId: "C062",
      nameZh: "黑色高腰A字半身裙",
      nameEn: "Black High-Waist A-Line Skirt",
      category: "女装",
      priceUsd: 19.99,
      origPriceUsd: 27.99,
      color: "黑色",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "【占位图】黑色·高腰A字半身裙·平铺正面图，纯白背景",
      tags: ["显瘦", "百搭", "大促爆款"],
      rating: 4.8
    },
    {
      itemId: "C071",
      nameZh: "雾灰蕾丝系带开衫",
      nameEn: "Mist Grey Lace Tie Cardigan",
      category: "女装",
      priceUsd: 24.99,
      origPriceUsd: 34.99,
      color: "浅灰",
      colorHex: "#9EA3AB",
      slot: "top",
      silhouette: "cardigan",
      imagePlaceholder: "雾灰蕾丝系带开衫平铺图",
      tags: ["温柔", "蕾丝", "秋冬"],
      rating: 4.8
    },
    {
      itemId: "C072",
      nameZh: "摩卡粗棒针开衫",
      nameEn: "Mocha Chunky Knit Cardigan",
      category: "女装",
      priceUsd: 27.99,
      origPriceUsd: 38.99,
      color: "摩卡棕",
      colorHex: "#7A5C48",
      slot: "top",
      silhouette: "cardigan",
      imagePlaceholder: "摩卡粗棒针开衫平铺图",
      tags: ["复古", "保暖", "百搭"],
      rating: 4.7
    },
    {
      itemId: "C073",
      nameZh: "奶白绞花毛衣",
      nameEn: "Cream Cable-Knit Sweater",
      category: "女装",
      priceUsd: 25.99,
      origPriceUsd: 35.99,
      color: "奶白",
      colorHex: "#F3EFE4",
      slot: "top",
      silhouette: "sweater",
      imagePlaceholder: "奶白绞花毛衣平铺图",
      tags: ["温柔", "减龄", "秋冬"],
      rating: 4.9
    },
    {
      itemId: "C074",
      nameZh: "藏青刺绣卫衣",
      nameEn: "Navy Embroidered Sweatshirt",
      category: "女装",
      priceUsd: 22.99,
      origPriceUsd: 31.99,
      color: "藏青",
      colorHex: "#1D2D50",
      slot: "top",
      silhouette: "hoodie",
      imagePlaceholder: "藏青刺绣卫衣平铺图",
      tags: ["学院", "日常", "舒适"],
      rating: 4.7
    },
    {
      itemId: "C075",
      nameZh: "奶白泡泡袖衬衫",
      nameEn: "Cream Puff-Sleeve Blouse",
      category: "女装",
      priceUsd: 21.99,
      origPriceUsd: 29.99,
      color: "奶白",
      colorHex: "#F6F2E8",
      slot: "top",
      silhouette: "shirt",
      imagePlaceholder: "奶白泡泡袖衬衫平铺图",
      tags: ["甜美", "法式", "百搭"],
      rating: 4.8
    },
    {
      itemId: "C081",
      nameZh: "灰蓝垂感阔腿裤",
      nameEn: "Slate Blue Drape Wide-Leg Pants",
      category: "女装",
      priceUsd: 23.99,
      origPriceUsd: 32.99,
      color: "雾霾蓝",
      colorHex: "#6C8EAD",
      slot: "bottom",
      silhouette: "trousers",
      imagePlaceholder: "灰蓝垂感阔腿裤平铺图",
      tags: ["通勤", "垂感", "显瘦"],
      rating: 4.8
    },
    {
      itemId: "C082",
      nameZh: "格纹斜裁拼接裙",
      nameEn: "Plaid Bias-Cut Midi Skirt",
      category: "女装",
      priceUsd: 24.99,
      origPriceUsd: 33.99,
      color: "咖格",
      colorHex: "#6B5344",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "格纹斜裁拼接裙平铺图",
      tags: ["复古", "设计感", "秋冬"],
      rating: 4.7
    },
    {
      itemId: "C083",
      nameZh: "蓝灰细格蛋糕裙",
      nameEn: "Blue-Grey Gingham Tiered Skirt",
      category: "女装",
      priceUsd: 22.99,
      origPriceUsd: 30.99,
      color: "蓝灰",
      colorHex: "#7C8C9E",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "蓝灰细格蛋糕裙平铺图",
      tags: ["甜美", "灵动", "日常"],
      rating: 4.8
    },
    {
      itemId: "C084",
      nameZh: "藏青格纹织带牛仔裤",
      nameEn: "Navy Plaid-Trim Denim Jeans",
      category: "女装",
      priceUsd: 26.99,
      origPriceUsd: 36.99,
      color: "藏青",
      colorHex: "#243452",
      slot: "bottom",
      silhouette: "jeans",
      imagePlaceholder: "藏青格纹织带牛仔裤平铺图",
      tags: ["街头", "牛仔", "百搭"],
      rating: 4.7
    },
    {
      itemId: "C085",
      nameZh: "千鸟格百褶短裙",
      nameEn: "Houndstooth Pleated Mini Skirt",
      category: "女装",
      priceUsd: 18.99,
      origPriceUsd: 26.99,
      color: "黑白格",
      colorHex: "#3A3D42",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "千鸟格百褶短裙平铺图",
      tags: ["学院", "显高", "大促爆款"],
      rating: 4.9
    },
    {
      itemId: "C091",
      nameZh: "雾蓝珍珠蕾丝胸衣",
      nameEn: "Mist Blue Pearl Lace Corset Top",
      category: "女装",
      priceUsd: 29.99,
      origPriceUsd: 42.99,
      color: "雾蓝",
      colorHex: "#738CA3",
      slot: "top",
      silhouette: "shirt",
      imagePlaceholder: "雾蓝珍珠蕾丝胸衣平铺图",
      tags: ["甜美", "蕾丝", "复古"],
      rating: 4.9
    },
    {
      itemId: "C101",
      nameZh: "雾蓝蕾丝六层蓬蓬裙",
      nameEn: "Mist Blue 6-Tier Lace Cake Skirt",
      category: "女装",
      priceUsd: 34.99,
      origPriceUsd: 48.99,
      color: "雾蓝",
      colorHex: "#7A93AA",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "雾蓝蕾丝六层蓬蓬裙平铺图",
      tags: ["甜美", "蓬蓬裙", "洋装"],
      rating: 4.9
    },
    {
      itemId: "C111",
      nameZh: "月白交领冰蓝披帛上衣",
      nameEn: "Moon White Cross-Collar Ice-Blue Stole Top",
      category: "女装",
      priceUsd: 31.99,
      origPriceUsd: 45.99,
      color: "月白",
      colorHex: "#DDEAF4",
      slot: "top",
      silhouette: "shirt",
      imagePlaceholder: "月白交领冰蓝披帛上衣平铺图",
      tags: ["国风", "清冷", "披帛"],
      rating: 4.9
    },
    {
      itemId: "C121",
      nameZh: "藏青樱粉流苏百褶长裙",
      nameEn: "Navy Pleated Skirt with Sakura Tassel Belt",
      category: "女装",
      priceUsd: 32.99,
      origPriceUsd: 46.99,
      color: "藏青",
      colorHex: "#1D2C4D",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "藏青樱粉流苏百褶长裙平铺图",
      tags: ["国风", "百褶", "显瘦"],
      rating: 4.9
    },
    {
      itemId: "C112",
      nameZh: "冰蓝金边樱粉结马甲衬衫",
      nameEn: "Sky Blue Gold-Trim Vest Blouse with Pink Bow",
      category: "女装",
      priceUsd: 35.99,
      origPriceUsd: 49.99,
      color: "冰蓝",
      colorHex: "#89B9DB",
      slot: "top",
      silhouette: "shirt",
      imagePlaceholder: "冰蓝金边樱粉结马甲衬衫平铺图",
      tags: ["甜美", "学院", "复古"],
      rating: 4.9
    },
    {
      itemId: "C122",
      nameZh: "冰蓝云纹金边荷叶半裙",
      nameEn: "Sky Blue Cloud-Pattern Gold-Trim Ruffle Skirt",
      category: "女装",
      priceUsd: 34.99,
      origPriceUsd: 48.99,
      color: "冰蓝",
      colorHex: "#98C4E2",
      slot: "bottom",
      silhouette: "pleated_skirt",
      imagePlaceholder: "冰蓝云纹金边荷叶半裙平铺图",
      tags: ["甜美", "云纹", "荷叶边"],
      rating: 4.9
    }
  ];

  var FEATURED_IDS = [
    "C008", "C004", "C014", "C013", "C017", "C018", "C040",
    "C002", "C006", "C012", "C016", "C039", "C061", "C062",
    "C001", "C003", "C005", "C010", "C041"
  ];

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getDefaultTimeWindow() {
    var fixedStart = "2026-11-27T00:00:00-05:00";
    var fixedEnd = "2026-12-31T23:59:59-05:00";
    var startMs = Date.parse(fixedStart);
    var endMs = Date.parse(fixedEnd);
    var now = Date.now();

    if (now >= startMs && now <= endMs) {
      return {
        start: fixedStart,
        end: fixedEnd,
        timezone: "America/New_York"
      };
    }

    var dayMs = 24 * 60 * 60 * 1000;
    return {
      start: new Date(now - 7 * dayMs).toISOString(),
      end: new Date(now + 14 * dayMs).toISOString(),
      timezone: "America/New_York"
    };
  }

  function buildFeaturedItems() {
    var byId = {};
    for (var i = 0; i < CATALOG_ITEMS.length; i += 1) {
      byId[CATALOG_ITEMS[i].itemId] = CATALOG_ITEMS[i];
    }
    for (var s = 0; s < SUPPLEMENTAL_ITEMS.length; s += 1) {
      byId[SUPPLEMENTAL_ITEMS[s].itemId] = SUPPLEMENTAL_ITEMS[s];
    }
    var list = [];
    for (var j = 0; j < FEATURED_IDS.length; j += 1) {
      var item = byId[FEATURED_IDS[j]];
      if (item) {
        list.push(cloneJson(item));
      }
    }
    return list;
  }

  function buildDefaultActivityDetail() {
    return {
      activity_id: "demo_ootd_blackfriday_2026",
      gameplay: "quiz",
      region: "US",
      locales: ["zh", "en"],
      default_locale: "zh",
      time_window: getDefaultTimeWindow(),
      limits: {
        per_user_draws: 3,
        per_user_wins: 1,
        reset_period: "none"
      },
      tiers: [
        {
          prize_id: "T1_COUPON_50",
          probability: 0.05,
          stock_total: 20,
          issued: 3,
          remaining: 17,
          reward: { type: "coupon", value: 50, currency: "USD", min_spend: 99 },
          i18n: {
            zh: { name: "USD 50 虚构大促满减券" },
            en: { name: "USD 50 虚构大促满减券" }
          }
        },
        {
          prize_id: "T2_COUPON_15",
          probability: 0.20,
          stock_total: 150,
          issued: 42,
          remaining: 108,
          reward: { type: "coupon", value: 15, currency: "USD", min_spend: 49 },
          i18n: {
            zh: { name: "USD 15 虚构无门槛体验券" },
            en: { name: "USD 15 虚构无门槛体验券" }
          }
        },
        {
          prize_id: "T3_FREESHIP",
          probability: 0.35,
          stock_total: 800,
          issued: 120,
          remaining: 680,
          reward: { type: "free_shipping", value: 1 },
          i18n: {
            zh: { name: "虚构免邮权益一次" },
            en: { name: "虚构免邮权益一次" }
          }
        }
      ],
      ruleSummary: "【美国站 · 黑五穿搭季】每位模拟用户整场可参与 3 次、最多中奖 1 次；奖池共 3 档，综合中奖率 60%（其余 40% 为未中奖），各档名额抢完即止、不回落。",
      h5_config: {
        templateType: "ootd_price_box",
        challengeTitle: "黑五派对穿搭 · 选一套 OOTD 并猜大促折后总价",
        challengeHint: "拖衣猜价有机会赢大促券",
        theme: {
          primaryColor: "#FF2D6F",
          secondaryColor: "#1A1A2E",
          bgStyle: "gradient-dark"
        },
        pickCount: 2,
        featuredItems: buildFeaturedItems(),
        outfitSets: cloneJson(OUTFIT_SETS)
      },
      assumptions: [
        { path: "time_window.timezone", value: "America/New_York", reason: "美国站默认使用纽约时间" },
        { path: "limits.reset_period", value: "none", reason: "需求未指定每日重置，按整场累计" }
      ]
    };
  }

  var DEFAULT_ACTIVITY_DETAIL = buildDefaultActivityDetail();

  var MockData = {
    CATALOG_ITEMS: CATALOG_ITEMS,
    SUPPLEMENTAL_ITEMS: SUPPLEMENTAL_ITEMS,
    OUTFIT_SETS: OUTFIT_SETS,
    DEFAULT_ACTIVITY_DETAIL: DEFAULT_ACTIVITY_DETAIL,
    getDefaultTimeWindow: getDefaultTimeWindow,
    createFreshActivityDetail: buildDefaultActivityDetail
  };

  root.MockData = MockData;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = MockData;
  }
})(typeof window !== "undefined" ? window : globalThis);
