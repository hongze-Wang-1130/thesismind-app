// 技术 / 软件 logo 的总目录（人改这一份；scripts/build-tech-logos.ts 据此生成 src/lib/techLogos.data.ts、src/assets/tech-logos/、
// src/lib/techLogos.sources.json 和管理端的 src/admin/techLogoHidden.ts）。
//
// 用户 10-21：“现在好多的技术栈呀框架呀的logo还是没有，尽量多一点，能使用官方的用官方的，没有就去截图或者自己绘制”。
// 来源按这个顺序挑（src 写法）：
//   ① 开放许可、照官方图形整理的图标包，彩色优先——"logos:名"（gilbarbara/logos，CC0）、"devicon:名"（MIT）、
//      "vscode-icons:名"（MIT）、"skill-icons:名"（MIT）；只有单色的用 "si:名"（Simple Icons，CC0，官方图形 + 官方品牌色）；
//   ② 包里没有的："official:文件名"——从该软件官网（产品页 / 品牌资源页 / 官网自带的 logo 或 favicon）取的官方 logo，
//      原件放 scripts/tech-logos/official/，url 记从哪个官网地址取的；只从官方站取、不登录、不绕验证；
//   ③ 实在取不到的："drawn:文件名"——照官方配色和形状特征自己画的，放 scripts/tech-logos/drawn/。
// hidden：名字是门户发版禁用词（deploy/scan_partner_bundle.py 的词表，防代理看出平台自己的后端技术栈）——门户的映射表里只存
// 名字的哈希、图形文件用编号命名、图形里没有字，客户写了这个名字照样显示 logo；管理端另有一份编号→名字（src/admin/techLogoHidden.ts）。
// 名字怎么写都认：大小写、空格、横线、点、全角符号都抹掉再比（src/lib/techLogoKey.ts 的 techKey），带版本号、括号说明、
// “A + B”组合、后面跟中文的，src/lib/techLogos.ts 会依次退一步再认，所以别名里不用列这些变体。

export type GroupId =
  | "ide" | "lang" | "web" | "db" | "ops" | "data"
  | "ee" | "mech" | "civil" | "design" | "media" | "stats" | "music" | "office" | "platform";

/** 分组（管理端图标库按这个分；顺序就是展示顺序） */
export const GROUPS: [GroupId, string][] = [
  ["ide", "开发工具"], ["lang", "编程语言"], ["web", "框架与前端"], ["db", "数据库与中间件"], ["ops", "部署与协作"],
  ["data", "数据与算法"], ["ee", "电子电气与控制"], ["mech", "机械与仿真"], ["civil", "土木建筑与地理"],
  ["design", "设计"], ["media", "影视动画与游戏"], ["stats", "数学建模与统计"], ["music", "音乐"], ["office", "办公与文档"],
  ["platform", "平台与服务"],
];

export type Entry = {
  /** 图形文件名（小写、横线；hidden 的用 x1、x2……这种编号） */
  id: string;
  /** 规范名（管理端图标库、悬停提示） */
  title: string;
  group: GroupId;
  /** 来源，见文件头 */
  src: string;
  /** 别的写法（规范名自动算一种） */
  aliases?: string[];
  /** 名字是门户禁用词：门户只存哈希 */
  hidden?: boolean;
  /** official：从哪个官网地址取的；drawn：照哪个官网的样子画的 */
  url?: string;
  /** 深色主题：默认自动（黑 / 太暗的提亮、黑白反过来）；keep = 原样（自带深底的徽标） */
  dark?: "keep";
};

const e = (group: GroupId) => (id: string, title: string, src: string, aliases: string[] = [], extra: Partial<Entry> = {}): Entry => ({
  id, title, group, src, aliases, ...extra,
});

const ide = e("ide");
const lang = e("lang");
const web = e("web");
const db = e("db");
const ops = e("ops");
const data = e("data");
const ee = e("ee");
const mech = e("mech");
const civil = e("civil");
const design = e("design");
const media = e("media");
const stats = e("stats");
const music = e("music");
const office = e("office");
const platform = e("platform");

export const CATALOG: Entry[] = [
  // ── 开发工具 ──
  ide("intellij-idea", "IntelliJ IDEA", "logos:intellij-idea", ["IntelliJ", "IDEA", "IntelliJ IDEA Ultimate", "IntelliJ IDEA Community", "IDEA 旗舰版", "IDEA 社区版"]),
  ide("pycharm", "PyCharm", "logos:pycharm", ["PyCharm Professional", "PyCharm Community", "PyCharm 专业版", "PyCharm 社区版"]),
  ide("webstorm", "WebStorm", "logos:webstorm"),
  ide("clion", "CLion", "logos:clion"),
  ide("datagrip", "DataGrip", "logos:datagrip"),
  ide("goland", "GoLand", "logos:goland"),
  ide("phpstorm", "PhpStorm", "logos:phpstorm"),
  ide("jetbrains", "JetBrains", "logos:jetbrains-icon"),
  ide("vscode", "VS Code", "logos:visual-studio-code", ["Visual Studio Code", "VSCode"]),
  ide("visual-studio", "Visual Studio", "logos:visual-studio", ["VS", "Visual Studio 2019", "Visual Studio 2022", "VS2019", "VS2022"]),
  ide("eclipse", "Eclipse", "logos:eclipse-icon", ["Eclipse IDE", "Eclipse for Java"]),
  ide("myeclipse", "MyEclipse", "official:myeclipse.png", [], { url: "https://www.genuitec.com/products/myeclipse/" }),
  ide("android-studio", "Android Studio", "devicon:androidstudio"),
  ide("xcode", "Xcode", "logos:xcode"),
  ide("hbuilderx", "HBuilderX", "official:hbuilderx.png", ["HBuilder", "HBuilder X"], { url: "https://www.dcloud.io/hbuilderx.html" }),
  ide("wechat-devtools", "微信开发者工具", "si:wechat", ["微信开发者", "微信小程序开发者工具", "WeChat DevTools"]),
  ide("jupyter", "Jupyter", "devicon:jupyter", ["Jupyter Notebook", "JupyterLab", "ipynb"]),
  ide("anaconda", "Anaconda", "devicon:anaconda", ["Conda", "Miniconda"]),
  ide("spyder", "Spyder", "devicon:spyder", ["Spyder IDE"]),
  ide("sublime-text", "Sublime Text", "logos:sublimetext-icon", ["Sublime"]),
  ide("navicat", "Navicat", "official:navicat.png", ["Navicat Premium", "Navicat for MySQL"], { url: "https://www.navicat.com.cn/" }),
  ide("dbeaver", "DBeaver", "devicon:dbeaver"),
  ide("postman", "Postman", "logos:postman-icon"),
  ide("apifox", "Apifox", "si:apifox"),
  ide("xshell", "Xshell", "official:xshell.png", ["XShell", "Xftp"], { url: "https://www.netsarang.com/zh/xshell/" }),

  // ── 编程语言 ──
  lang("java", "Java", "logos:java", ["JDK", "OpenJDK", "Java SE", "Java EE", "J2EE", "Jakarta EE", "Java Swing", "Swing", "AWT", "JSP", "Servlet", "Java Web", "JDBC", "Java 8", "Java 17", "JavaFX", "OpenJFX"]),
  lang("python", "Python", "logos:python", ["Py", "Python3", "CPython"]),
  lang("javascript", "JavaScript", "logos:javascript", ["JS", "ES6", "ECMAScript", "原生 JS"]),
  lang("typescript", "TypeScript", "logos:typescript-icon", ["TS"]),
  lang("c", "C", "logos:c", ["C 语言", "C语言", "ANSI C"]),
  lang("cpp", "C++", "logos:c-plusplus", ["CPP", "C plus plus", "MFC"]),
  lang("csharp", "C#", "logos:c-sharp", ["CSharp", "C Sharp", "C# 窗体"]),
  lang("dotnet", ".NET", "logos:dotnet", ["dotnet", ".NET Core", ".NET Framework", "ASP.NET", "ASP.NET Core", "ASP.NET MVC", "WPF", "WinForms", "Windows Forms"]),
  lang("go", "Go", "logos:go", ["Golang"]),
  lang("kotlin", "Kotlin", "logos:kotlin-icon"),
  lang("swift", "Swift", "logos:swift", ["SwiftUI"]),
  lang("php", "PHP", "logos:php"),
  lang("rust", "Rust", "logos:rust"),
  lang("r", "R", "logos:r-lang", ["R 语言", "R语言", "R Language"]),
  lang("rstudio", "RStudio", "devicon:rstudio", ["RStudio IDE", "Posit"]),
  lang("scala", "Scala", "logos:scala"),
  lang("dart", "Dart", "logos:dart"),
  lang("ruby", "Ruby", "logos:ruby", ["Ruby on Rails", "Rails"]),
  lang("lua", "Lua", "logos:lua"),
  lang("bash", "Shell", "logos:bash-icon", ["Bash", "Shell 脚本", "Linux Shell", "sh"]),
  lang("visual-basic", "Visual Basic", "devicon:visualbasic", ["VB", "VB.NET", "VBA", "VB6"]),
  lang("html", "HTML", "logos:html-5", ["HTML5", "H5"]),
  lang("css", "CSS", "logos:css-3", ["CSS3"]),
  lang("svg", "SVG", "logos:svg"),

  // ── 框架与前端 ──
  web("spring", "Spring", "logos:spring-icon", ["Spring Framework", "Spring MVC", "SpringMVC", "SSM", "SSH", "Spring JDBC", "Spring Data", "Spring Data JPA", "JPA", "Spring Cloud", "SpringCloud", "Spring Cloud Alibaba", "Spring AOP"]),
  web("spring-boot", "Spring Boot", "si:springboot", ["SpringBoot", "Spring Boot 2", "Spring Boot 3"]),
  web("spring-security", "Spring Security", "si:springsecurity", ["Spring Security+JWT"]),
  web("mybatis", "MyBatis", "official:mybatis.png", ["MyBatis-Plus", "MyBatisPlus", "MyBatis Plus", "iBatis"], { url: "https://mybatis.org/mybatis-3/" }),
  web("hibernate", "Hibernate", "logos:hibernate"),
  web("thymeleaf", "Thymeleaf", "logos:thymeleaf-icon"),
  web("struts", "Struts", "logos:struts", ["Struts2", "Apache Struts"]),
  web("shiro", "Shiro", "official:shiro.png", ["Apache Shiro"], { url: "https://shiro.apache.org/" }),
  web("lombok", "Lombok", "official:lombok.png", ["Project Lombok"], { url: "https://projectlombok.org/" }),
  web("dubbo", "Dubbo", "official:dubbo.png", ["Apache Dubbo"], { url: "https://dubbo.apache.org/" }),
  web("netty", "Netty", "official:netty.png", [], { url: "https://netty.io/" }),
  web("django", "Django", "logos:django-icon", ["Django REST framework", "DRF", "Django Admin"]),
  web("flask", "Flask", "devicon:flask"),
  web("x1", "", "logos:fastapi-icon", [], { hidden: true }),
  web("tkinter", "Tkinter", "drawn:tkinter.svg", ["Tk", "Tcl/Tk", "ttk"], { url: "https://www.tcl-lang.org/" }),
  web("qt", "Qt", "logos:qt", ["PyQt", "PyQt5", "PyQt6", "PySide", "PySide2", "PySide6", "Qt Creator", "Qt Designer", "QML"]),
  web("electron", "Electron", "logos:electron"),
  web("nodejs", "Node.js", "logos:nodejs-icon", ["Node", "NodeJS"]),
  web("express", "Express", "si:express", ["Express.js", "ExpressJS"]),
  web("koa", "Koa", "si:koa", ["Koa2"]),
  web("nestjs", "NestJS", "logos:nestjs", ["Nest"]),
  web("laravel", "Laravel", "logos:laravel"),
  web("thinkphp", "ThinkPHP", "official:thinkphp.png", ["TP", "TP6", "ThinkPHP6"], { url: "https://www.thinkphp.cn/" }),
  web("gin", "Gin", "logos:gin"),
  web("jwt", "JWT", "logos:jwt-icon", ["JSON Web Token", "Token 鉴权"]),
  web("bcrypt", "BCrypt", "drawn:bcrypt.svg", ["bcrypt 加密", "BCryptPasswordEncoder"]),
  web("swagger", "Swagger", "logos:swagger", ["OpenAPI", "Knife4j", "Swagger UI"]),
  web("vue", "Vue", "logos:vue", ["Vue.js", "Vuejs", "Vue2", "Vue3", "Vuex", "Vue Router", "VueRouter"]),
  web("pinia", "Pinia", "logos:pinia"),
  web("react", "React", "logos:react", ["React.js", "ReactJS", "React Native", "React Hooks"]),
  web("angular", "Angular", "logos:angular-icon", ["AngularJS"]),
  web("element-plus", "Element Plus", "official:element-plus.svg", ["Element UI", "ElementUI", "Element", "Element-Plus", "饿了么 UI"], { url: "https://element-plus.org/" }),
  web("ant-design", "Ant Design", "logos:ant-design", ["antd", "Ant Design Vue", "Ant Design Pro"]),
  web("vant", "Vant", "official:vant.png", ["Vant UI", "Vant4"], { url: "https://vant-ui.github.io/vant/" }),
  web("layui", "Layui", "official:layui.png", ["LayUI"], { url: "https://layui.dev/" }),
  web("bootstrap", "Bootstrap", "logos:bootstrap"),
  web("tailwind", "Tailwind CSS", "logos:tailwindcss-icon", ["Tailwind", "TailwindCSS"]),
  web("jquery", "jQuery", "devicon:jquery", ["JQ", "Ajax", "jQuery Ajax"]),
  web("uni-app", "uni-app", "official:uni-app.png", ["uniapp", "uni app", "uni-app x"], { url: "https://uniapp.dcloud.net.cn/" }),
  web("wechat-miniprogram", "微信小程序", "official:wechat-miniprogram.png", ["小程序", "原生微信小程序", "微信小程序原生", "WeChat Mini Program", "Mini Program"],
    { url: "https://mp.weixin.qq.com/cgi-bin/wx" }),
  web("flutter", "Flutter", "logos:flutter-icon"),
  web("android", "Android", "logos:android-icon", ["安卓", "Android App", "安卓 App"]),
  web("apple", "iOS", "logos:apple", ["Apple", "macOS", "iPhone", "iPad", "苹果"]),
  web("vite", "Vite", "logos:vitejs"),
  web("webpack", "Webpack", "logos:webpack"),
  web("axios", "Axios", "si:axios"),
  web("echarts", "ECharts", "official:echarts.png", ["Apache ECharts", "百度 ECharts", "ECharts 大屏"], { url: "https://echarts.apache.org/" }),
  web("threejs", "Three.js", "logos:threejs", ["ThreeJS", "Three"]),
  web("d3", "D3.js", "logos:d3", ["D3"]),
  web("leaflet", "Leaflet", "si:leaflet"),
  web("nuxt", "Nuxt", "logos:nuxt-icon", ["Nuxt.js", "NuxtJS"]),
  web("nextjs", "Next.js", "logos:nextjs-icon", ["NextJS", "Next"]),
  web("svelte", "Svelte", "logos:svelte-icon"),
  web("sass", "Sass", "logos:sass", ["SCSS"]),
  web("less", "Less", "logos:less"),

  // ── 数据库与中间件 ──
  db("mysql", "MySQL", "logos:mysql-icon", ["MySQL8", "MySQL 8.0", "MySQL 5.7", "MySQL57"]),
  db("sqlite", "SQLite", "devicon:sqlite", ["SQLite3"]),
  db("postgresql", "PostgreSQL", "logos:postgresql", ["Postgres", "PgSQL", "PG"]),
  db("oracle", "Oracle", "logos:oracle", ["Oracle 数据库", "Oracle Database", "Oracle 11g", "Oracle 19c"]),
  db("sql-server", "SQL Server", "devicon:microsoftsqlserver", ["SQLServer", "MSSQL", "Microsoft SQL Server", "SQL Server 2019"]),
  db("mongodb", "MongoDB", "logos:mongodb-icon", ["Mongo"]),
  db("x2", "", "logos:redis", [], { hidden: true }),
  db("elasticsearch", "Elasticsearch", "logos:elasticsearch", ["ES", "ElasticSearch", "ELK"]),
  db("rabbitmq", "RabbitMQ", "logos:rabbitmq-icon", ["MQ"]),
  db("kafka", "Kafka", "logos:kafka-icon", ["Apache Kafka"]),
  db("h2", "H2", "si:h2database", ["H2 Database", "H2 数据库"]),
  db("mariadb", "MariaDB", "logos:mariadb-icon"),
  db("neo4j", "Neo4j", "devicon:neo4j", ["Neo4J", "图数据库"]),
  db("hbase", "HBase", "logos:hbase", ["Apache HBase"]),
  db("minio", "MinIO", "si:minio", ["Minio"]),
  db("zookeeper", "ZooKeeper", "official:zookeeper.png", ["Apache ZooKeeper", "Zookeeper"], { url: "https://zookeeper.apache.org/" }),
  db("nacos", "Nacos", "official:nacos.png", [], { url: "https://nacos.io/" }),

  // ── 部署与协作 ──
  ops("git", "Git", "logos:git-icon"),
  ops("github", "GitHub", "logos:github-icon"),
  ops("gitee", "Gitee", "si:gitee", ["码云"]),
  ops("gitlab", "GitLab", "logos:gitlab-icon"),
  ops("docker", "Docker", "logos:docker-icon", ["Docker Compose", "容器"]),
  ops("kubernetes", "Kubernetes", "logos:kubernetes", ["K8s"]),
  ops("linux", "Linux", "logos:linux-tux"),
  ops("ubuntu", "Ubuntu", "logos:ubuntu"),
  ops("centos", "CentOS", "logos:centos-icon"),
  ops("windows", "Windows", "logos:microsoft-windows-icon", ["Win10", "Win11", "Windows 10", "Windows 11"]),
  ops("nginx", "Nginx", "logos:nginx"),
  ops("tomcat", "Tomcat", "logos:tomcat", ["Apache Tomcat", "Tomcat 9"]),
  ops("maven", "Maven", "devicon:maven", ["Apache Maven"]),
  ops("gradle", "Gradle", "logos:gradle"),
  ops("jenkins", "Jenkins", "logos:jenkins"),
  ops("npm", "npm", "logos:npm-icon", ["pnpm", "yarn"]),
  ops("jmeter", "JMeter", "si:apachejmeter", ["Apache JMeter"]),
  ops("junit", "JUnit", "devicon:junit", ["JUnit5", "JUnit 5", "JUnit4"]),
  ops("selenium", "Selenium", "logos:selenium"),

  // ── 数据与算法 ──
  data("tensorflow", "TensorFlow", "logos:tensorflow"),
  data("pytorch", "PyTorch", "logos:pytorch-icon", ["Torch"]),
  data("keras", "Keras", "devicon:keras"),
  data("opencv", "OpenCV", "logos:opencv", ["cv2"]),
  data("yolo", "YOLO", "si:yolo", ["YOLOv5", "YOLOv7", "YOLOv8", "YOLOv11", "YOLO11"]),
  data("ultralytics", "Ultralytics", "si:ultralytics"),
  data("scikit-learn", "scikit-learn", "devicon:scikitlearn", ["sklearn", "Scikit learn"]),
  data("pandas", "Pandas", "logos:pandas-icon"),
  data("numpy", "NumPy", "logos:numpy"),
  data("matplotlib", "Matplotlib", "logos:matplotlib-icon", ["pyplot"]),
  data("scipy", "SciPy", "si:scipy"),
  data("hadoop", "Hadoop", "logos:hadoop", ["Apache Hadoop", "HDFS", "MapReduce"]),
  data("spark", "Spark", "logos:apache-spark", ["Apache Spark", "PySpark", "Spark SQL", "Spark Streaming", "Spark MLlib"]),
  data("hive", "Hive", "official:hive.svg", ["Apache Hive", "HiveQL"], { url: "https://hive.apache.org/" }),
  data("flink", "Flink", "logos:apache-flink-icon", ["Apache Flink"]),
  data("scrapy", "Scrapy", "si:scrapy"),
  data("paddlepaddle", "飞桨", "si:paddlepaddle", ["PaddlePaddle", "Paddle", "PaddleOCR", "百度飞桨"]),
  data("hugging-face", "Hugging Face", "logos:hugging-face-icon", ["HuggingFace", "Transformers"]),
  data("tableau", "Tableau", "logos:tableau-icon"),
  data("power-bi", "Power BI", "logos:microsoft-power-bi", ["PowerBI"]),
  data("grafana", "Grafana", "logos:grafana"),

  // ── 电子电气与控制 ──
  ee("keil", "Keil", "official:keil.png", ["Keil MDK", "MDK", "MDK-ARM", "Keil uVision", "Keil μVision", "uVision", "Arm Keil", "Keil5", "Keil 5", "Keil C51", "C51"], { url: "https://www.keil.arm.com/" }),
  ee("stm32", "STM32", "si:stmicroelectronics", ["STMicroelectronics", "ST", "意法半导体", "STM32F103", "STM32 单片机", "STM32CubeIDE", "STM32 CubeIDE", "CubeIDE", "STM32CubeMX", "CubeMX", "STM32Cube"]),
  ee("espressif", "ESP32", "si:espressif", ["Espressif", "ESP8266", "乐鑫", "ESP-IDF"]),
  ee("arduino", "Arduino", "logos:arduino", ["Arduino IDE", "Arduino UNO"]),
  ee("raspberry-pi", "Raspberry Pi", "logos:raspberry-pi", ["树莓派", "RaspberryPi"]),
  ee("proteus", "Proteus", "vscode-icons:file-type-proteus", ["Proteus 8"]),
  ee("multisim", "Multisim", "si:multisim", ["NI Multisim"]),
  ee("altium", "Altium Designer", "official:altium.png", ["Altium", "AD", "AD20", "AD22", "Protel", "Protel 99SE"], { url: "https://www.altium.com/" }),
  ee("lceda", "嘉立创 EDA", "si:easyeda", ["立创 EDA", "嘉立创", "立创EDA", "嘉立创EDA", "EasyEDA", "LCEDA"]),
  ee("kicad", "KiCad", "si:kicad"),
  ee("quartus", "Quartus", "logos:intel", ["Quartus II", "Quartus Prime", "Intel Quartus"]),
  ee("vivado", "Vivado", "logos:amd", ["Xilinx Vivado", "AMD Vivado", "Vitis", "Xilinx", "赛灵思"]),
  ee("verilog", "Verilog", "vscode-icons:file-type-verilog", ["SystemVerilog", "Verilog HDL"]),
  ee("vhdl", "VHDL", "vscode-icons:file-type-vhdl"),
  ee("labview", "LabVIEW", "devicon:labview", ["NI LabVIEW"]),
  ee("tia-portal", "博途 TIA Portal", "official:siemens.svg", ["TIA Portal", "博途", "博图", "TIA", "TIA 博途", "Portal V16", "Portal V17"],
    { url: "https://www.siemens.com/global/en/products/automation/industry-software/automation-software/tia-portal.html" }),
  ee("step7", "STEP 7", "official:siemens.svg", ["STEP7", "STEP 7-Micro/WIN SMART", "STEP 7 Micro/WIN", "Micro/WIN SMART", "Micro/WIN", "S7-200", "S7-200 SMART", "S7-1200", "S7-1500", "S7-300", "西门子 PLC", "西门子"],
    { url: "https://www.siemens.com/global/en/products/automation/industry-software/automation-software/tia-portal/software/step7-tia-portal.html" }),
  ee("wincc", "WinCC", "official:siemens.svg", ["WinCC flexible", "WinCC Professional"], { url: "https://www.siemens.com/global/en/products/automation/industry-software/automation-software/scada/simatic-wincc-v7.html" }),
  ee("gx-works", "GX Works", "si:mitsubishi", ["GX Works2", "GX Works3", "GX Developer", "三菱", "三菱 PLC", "Mitsubishi", "FX3U", "三菱 FX"]),
  ee("codesys", "CODESYS", "official:codesys.svg", ["Codesys"], { url: "https://www.codesys.com/" }),
  ee("omron", "欧姆龙", "official:omron.png", ["Omron", "CX-Programmer", "Sysmac Studio", "欧姆龙 PLC"], { url: "https://www.omron.com/" }),
  ee("schneider", "施耐德", "si:schneiderelectric", ["Schneider", "Schneider Electric", "施耐德电气", "EcoStruxure", "SoMachine"]),
  ee("kingview", "组态王", "official:kingview.png", ["KingView", "亚控组态王"], { url: "http://www.kingview.com/" }),
  ee("mcgs", "MCGS", "official:mcgs.png", ["昆仑通态", "MCGS 组态", "MCGS 嵌入版"], { url: "http://www.mcgs.com.cn/" }),

  // ── 机械与仿真 ──
  mech("solidworks", "SolidWorks", "drawn:solidworks.svg", ["SOLIDWORKS", "SW", "SolidWorks 2022"], { url: "https://www.solidworks.com/" }),
  mech("ug-nx", "UG NX", "official:siemens-nx.png", ["UG", "NX", "Siemens NX", "Unigraphics", "UG NX 12"], { url: "https://plm.sw.siemens.com/en-US/nx/" }),
  mech("creo", "Creo", "official:creo.png", ["PTC Creo", "Pro/E", "ProE", "Pro/Engineer"], { url: "https://www.ptc.com/en/products/creo" }),
  mech("catia", "CATIA", "si:dassaultsystemes", ["Dassault", "达索", "CATIA V5"]),
  mech("inventor", "Inventor", "si:autodesk", ["Autodesk Inventor"]),
  mech("autocad", "AutoCAD", "si:autocad", ["Auto CAD", "CAD", "AutoCAD 2020", "Autodesk AutoCAD"]),
  mech("autodesk", "Autodesk", "si:autodesk", ["欧特克"]),
  mech("fusion", "Fusion 360", "devicon:fusion", ["Fusion", "Autodesk Fusion"]),
  mech("caxa", "CAXA", "official:caxa.png", ["CAXA 电子图板", "CAXA CAD", "CAXA 3D"], { url: "https://www.caxa.com/" }),
  mech("ansys", "ANSYS", "devicon:ansys", ["Ansys Workbench", "Workbench", "Fluent", "ANSYS Fluent"]),
  mech("abaqus", "ABAQUS", "si:dassaultsystemes", ["Abaqus", "SIMULIA"]),
  mech("adams", "ADAMS", "drawn:adams.svg", ["Adams", "MSC Adams"], { url: "https://hexagon.com/products/product-groups/computer-aided-engineering-software/adams" }),
  mech("comsol", "COMSOL", "official:comsol.png", ["COMSOL Multiphysics", "Comsol"], { url: "https://www.comsol.com/" }),
  mech("freecad", "FreeCAD", "si:freecad"),
  mech("mastercam", "Mastercam", "official:mastercam.png", ["MasterCAM"], { url: "https://www.mastercam.com/" }),

  // ── 土木建筑与地理 ──
  civil("revit", "Revit", "si:autodeskrevit", ["Autodesk Revit", "BIM", "Revit 2020"]),
  civil("civil-3d", "Civil 3D", "si:autodesk", ["Autodesk Civil 3D", "Civil3D"]),
  civil("navisworks", "Navisworks", "si:autodesk", ["Autodesk Navisworks"]),
  civil("tangent", "天正建筑", "official:tangent.png", ["天正", "T20 天正建筑", "天正 CAD", "天正结构", "天正给排水", "天正暖通", "天正电气", "T20"], { url: "http://www.tangent.com.cn/" }),
  civil("pkpm", "PKPM", "official:pkpm.png", ["PKPM 结构", "PKPM-CAD"], { url: "https://www.pkpm.cn/" }),
  civil("yjk", "盈建科 YJK", "official:yjk.png", ["YJK", "盈建科"], { url: "https://www.yjk.cn/" }),
  civil("glodon", "广联达", "official:glodon.png", ["Glodon", "广联达 GTJ", "GTJ", "广联达计价", "广联达算量"], { url: "https://www.glodon.com/" }),
  civil("midas", "MIDAS", "official:midas.png", ["MIDAS Civil", "MIDAS Gen", "迈达斯", "Midas"], { url: "https://www.midasit.com/" }),
  civil("sketchup", "SketchUp", "si:sketchup", ["草图大师", "Sketch Up", "SU"]),
  civil("rhino", "Rhino", "si:rhinoceros", ["Rhinoceros", "犀牛", "Rhino 7"]),
  civil("grasshopper", "Grasshopper", "official:grasshopper.png", ["GH", "草蜢"], { url: "https://www.grasshopper3d.com/" }),
  civil("lumion", "Lumion", "official:lumion.png", [], { url: "https://lumion.com/" }),
  civil("enscape", "Enscape", "official:enscape.svg", [], { url: "https://www.chaos.com/enscape" }),
  civil("d5", "D5 渲染器", "official:d5.png", ["D5", "D5 Render"], { url: "https://www.d5render.com/" }),
  civil("vray", "V-Ray", "official:vray.svg", ["VRay", "Vray"], { url: "https://www.chaos.com/vray" }),
  civil("3ds-max", "3ds Max", "devicon:3dsmax", ["3dsMax", "3D Max", "3DMAX", "3D Studio Max", "Autodesk 3ds Max"]),
  civil("arcgis", "ArcGIS", "si:arcgis", ["ArcMap", "ArcGIS Pro", "ESRI"]),
  civil("qgis", "QGIS", "si:qgis"),

  // ── 设计 ──
  design("photoshop", "Photoshop", "logos:adobe-photoshop", ["PS", "Adobe Photoshop"], { dark: "keep" }),
  design("illustrator", "Illustrator", "logos:adobe-illustrator", ["Adobe Illustrator"], { dark: "keep" }),
  design("indesign", "InDesign", "logos:adobe-indesign", ["Adobe InDesign", "ID 排版"], { dark: "keep" }),
  design("lightroom", "Lightroom", "logos:adobe-lightroom", ["LR", "Adobe Lightroom"], { dark: "keep" }),
  design("xd", "Adobe XD", "logos:adobe-xd", ["XD"], { dark: "keep" }),
  design("dreamweaver", "Dreamweaver", "logos:adobe-dreamweaver", ["DW", "Adobe Dreamweaver"], { dark: "keep" }),
  design("animate", "Animate", "logos:adobe-animate", ["Adobe Animate", "Flash", "An"], { dark: "keep" }),
  design("coreldraw", "CorelDRAW", "si:coreldraw", ["CDR", "Corel"]),
  design("figma", "Figma", "logos:figma"),
  design("sketch", "Sketch", "logos:sketch"),
  design("axure", "Axure RP", "official:axure.png", ["Axure", "Axure RP 9"], { url: "https://www.axure.com/" }),
  design("modao", "墨刀", "official:modao.png", ["Modao"], { url: "https://modao.cc/" }),
  design("mastergo", "MasterGo", "official:mastergo.png", [], { url: "https://mastergo.com/" }),
  design("jsdesign", "即时设计", "official:jsdesign.png", ["JsDesign"], { url: "https://js.design/", dark: "keep" }),
  design("canva", "Canva", "devicon:canva", ["可画"]),
  design("procreate", "Procreate", "official:procreate.png", [], { url: "https://procreate.com/", dark: "keep" }),
  design("krita", "Krita", "si:krita"),
  design("gimp", "GIMP", "devicon:gimp"),
  design("inkscape", "Inkscape", "devicon:inkscape"),
  design("keyshot", "KeyShot", "official:keyshot.png", ["Keyshot"], { url: "https://www.keyshot.com/" }),
  design("zbrush", "ZBrush", "official:zbrush.png", ["Zbrush"], { url: "https://www.maxon.net/en/zbrush" }),
  design("clo3d", "CLO 3D", "official:clo3d.png", ["CLO", "CLO3D"], { url: "https://www.clo3d.com/" }),
  design("marvelous-designer", "Marvelous Designer", "official:marvelous-designer.png", [], { url: "https://www.marvelousdesigner.com/" }),
  design("richpeace", "富怡服装 CAD", "official:richpeace.png", ["富怡", "富怡 CAD", "服装 CAD", "富怡服装CAD"], { url: "https://www.richpeace.com/" }),

  // ── 影视动画与游戏 ──
  media("premiere", "Premiere", "logos:adobe-premiere", ["Premiere Pro", "PR", "Adobe Premiere", "Adobe Premiere Pro"], { dark: "keep" }),
  media("after-effects", "After Effects", "logos:adobe-after-effects", ["AE", "Adobe After Effects"], { dark: "keep" }),
  media("audition", "Audition", "skill-icons:audition", ["AU", "Adobe Audition"], { dark: "keep" }),
  media("davinci", "达芬奇", "si:davinciresolve", ["DaVinci Resolve", "DaVinci", "达芬奇调色"]),
  media("capcut", "剪映", "official:capcut.png", ["CapCut", "剪映专业版"], { url: "https://www.capcut.cn/", dark: "keep" }),
  media("final-cut", "Final Cut Pro", "official:final-cut-pro.png", ["Final Cut", "FCPX", "FCP"], { url: "https://www.apple.com/final-cut-pro/", dark: "keep" }),
  media("maya", "Maya", "devicon:maya", ["Autodesk Maya"]),
  media("blender", "Blender", "logos:blender"),
  media("c4d", "C4D", "si:cinema4d", ["Cinema 4D", "Cinema4D", "Maxon Cinema 4D"]),
  media("houdini", "Houdini", "si:houdini"),
  media("unity", "Unity", "logos:unity", ["Unity3D", "Unity 3D", "团结引擎"]),
  media("unreal", "Unreal Engine", "logos:unrealengine-icon", ["Unreal", "UE4", "UE5", "虚幻引擎", "虚幻"]),
  media("godot", "Godot", "logos:godot-icon", ["Godot Engine"]),

  // ── 数学建模与统计 ──
  stats("matlab", "MATLAB", "devicon:matlab", ["Matlab", "MATLAB R2022"]),
  stats("simulink", "Simulink", "official:simulink.png", ["MATLAB/Simulink", "Simscape"], { url: "https://www.mathworks.com/products/simulink.html" }),
  stats("mathematica", "Mathematica", "si:wolframmathematica", ["Wolfram Mathematica", "Wolfram"]),
  stats("maple", "Maple", "official:maple.svg", ["Maplesoft"], { url: "https://www.maplesoft.com/products/Maple/" }),
  stats("lingo", "Lingo", "official:lingo.png", ["LINGO", "LINDO"], { url: "https://www.lindo.com/" }),
  stats("spss", "SPSS", "devicon:spss", ["IBM SPSS", "SPSS Statistics", "SPSSPRO", "SPSS 26", "AMOS", "IBM SPSS Amos", "Amos"]),
  stats("stata", "Stata", "official:stata.svg", ["STATA", "Stata 17"], { url: "https://www.stata.com/" }),
  stats("sas", "SAS", "vscode-icons:file-type-sas", ["SAS 9.4"]),
  stats("eviews", "EViews", "official:eviews.png", ["Eviews"], { url: "https://www.eviews.com/" }),
  stats("origin", "Origin", "official:origin.png", ["OriginPro", "OriginLab", "Origin 2021"], { url: "https://www.originlab.com/" }),
  stats("minitab", "Minitab", "devicon:minitab"),
  stats("gurobi", "Gurobi", "si:gurobi"),

  // ── 音乐 ──
  music("cubase", "Cubase", "si:steinberg", ["Steinberg", "Nuendo", "Cubase Pro"]),
  music("logic-pro", "Logic Pro", "official:logic-pro.png", ["Logic Pro X", "Logic"], { url: "https://www.apple.com/logic-pro/", dark: "keep" }),
  music("fl-studio", "FL Studio", "official:fl-studio.png", ["FL", "水果", "Fruity Loops"], { url: "https://www.image-line.com/fl-studio/" }),
  music("ableton", "Ableton Live", "skill-icons:ableton-light", ["Ableton"]),
  music("pro-tools", "Pro Tools", "si:protools", ["ProTools", "Avid Pro Tools"]),
  music("musescore", "MuseScore", "official:musescore.png", [], { url: "https://musescore.org/" }),
  music("sibelius", "Sibelius", "official:avid.svg", ["Avid Sibelius"], { url: "https://www.avid.com/sibelius" }),

  // ── 办公与文档 ──
  office("word", "Word", "vscode-icons:file-type-word", ["Microsoft Word", "MS Word"]),
  office("excel", "Excel", "vscode-icons:file-type-excel", ["Microsoft Excel", "MS Excel"]),
  office("powerpoint", "PowerPoint", "vscode-icons:file-type-powerpoint", ["PPT", "Microsoft PowerPoint"]),
  office("visio", "Visio", "logos:microsoft-icon", ["Microsoft Visio"]),
  office("wps", "WPS", "official:wps.png", ["WPS Office", "金山 WPS"], { url: "https://www.wps.cn/" }),
  office("xmind", "XMind", "official:xmind.png", ["Xmind"], { url: "https://xmind.cn/" }),
  office("latex", "LaTeX", "devicon:latex", ["TeX", "XeLaTeX", "TeXLive", "CTeX"]),
  office("overleaf", "Overleaf", "si:overleaf"),
  office("markdown", "Markdown", "logos:markdown", ["MD"]),
  office("typora", "Typora", "official:typora.png", [], { url: "https://typora.io/" }),
  office("notion", "Notion", "logos:notion-icon"),
  office("zotero", "Zotero", "si:zotero"),

  // ── 平台与服务 ──
  platform("wechat", "微信", "si:wechat", ["WeChat", "微信公众号", "公众号"]),
  platform("wechat-pay", "微信支付", "official:wechat-pay.png", ["WeChat Pay", "微信支付沙箱"], { url: "https://pay.weixin.qq.com/" }),
  platform("alipay", "支付宝", "si:alipay", ["Alipay", "支付宝沙箱", "支付宝支付", "模拟支付"]),
  platform("qq", "QQ", "si:qq", ["QQ 登录"]),
  platform("amap", "高德地图", "official:amap.png", ["高德", "高德地图 API", "AMap"], { url: "https://lbs.amap.com/" }),
  platform("baidu-map", "百度地图", "official:baidu-map.png", ["百度地图 API", "BMap"], { url: "https://lbsyun.baidu.com/" }),
  platform("baidu", "百度", "si:baidu", ["Baidu"]),
  platform("aliyun", "阿里云", "si:alibabacloud", ["Alibaba Cloud", "Aliyun", "阿里云 OSS", "OSS"]),
  platform("tencent-cloud", "腾讯云", "official:tencent-cloud.png", ["Tencent Cloud", "腾讯云 COS", "COS"], { url: "https://cloud.tencent.com/" }),
  platform("huawei", "华为", "si:huawei", ["Huawei", "华为云"]),
  platform("harmonyos", "HarmonyOS", "si:harmonyos", ["鸿蒙", "鸿蒙系统", "OpenHarmony", "ArkTS", "ArkUI", "DevEco Studio"]),
  platform("dingtalk", "钉钉", "official:dingtalk.png", ["DingTalk"], { url: "https://www.dingtalk.com/" }),
  platform("feishu", "飞书", "official:feishu.png", ["Feishu", "Lark"], { url: "https://www.feishu.cn/" }),
];

/** hidden 那几个的真名与写法（只收后台自己的技术栈；对话接口 / 大模型品牌一概不收——系统对客户不说 AI，代理也不许看出用什么模型，
 *  门户包里连这些品牌的图形都不放，10-21）（不进门户：生成器只把它们的哈希写进 techLogos.data.ts，名字写进管理端的 techLogoHidden.ts）。
 *  这份目录只在构建前脚本里用，不被前端 import。 */
export const HIDDEN_NAMES: Record<string, { title: string; aliases: string[] }> = {
  x1: { title: "FastAPI", aliases: ["Fast API"] },
  x2: { title: "Redis", aliases: ["Redis 缓存", "Redisson", "Spring Data Redis"] },
};
