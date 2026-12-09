// 技术 logo 覆盖盘点：除了从后端源码里读的名字（能力表各交付物的常用软件、选技术栈的选项、毕业设计首页各门类的默认 logo，
// 见 scripts/check-tech-logos.ts），各专业毕设常见的软件 / 语言 / 框架 / 数据库 / 工具都列在这里，按客户、运营常写的样子写。
// 各专业平等：计算机之外的电子电气、机械、土木建筑、设计、影视动画、数学建模、音乐都要有。加新名字就加在这里，跑覆盖检查。
//
// 名字是门户禁用词的（后台自己的技术栈）不写在这里：门户代码里不许出现，检查脚本按哈希另查（HIDDEN_NAMES）。

export const INVENTORY: Record<string, string[]> = {
  "成品商城（线上已填过的）": [
    "Python", "Tkinter", "SQLite", "Java", "Spring Boot", "Spring JDBC", "JavaScript", "CSS", "SVG", "H2", "BCrypt", "Maven", "MySQL??",
  ],
  "计算机 · 语言": [
    "Java", "Python", "C", "C++", "C#", "Go", "PHP", "Kotlin", "Swift", "TypeScript", "JavaScript", "HTML", "CSS", "R", "Rust", "Scala",
    "Dart", "Ruby", "Lua", "Shell", "Visual Basic", "SVG",
  ],
  "计算机 · 框架与前端": [
    "Spring", "Spring Boot", "Spring MVC", "Spring Cloud", "Spring Security", "SSM", "MyBatis", "MyBatis-Plus", "Hibernate", "JPA", "Thymeleaf",
    "JSP", "Servlet", "Struts2", "Shiro", "Lombok", "Dubbo", "Netty", "JavaFX", "Swing", "Django", "Flask", "Tkinter", "PyQt5", "Qt",
    "Electron", "Node.js", "Express", "Koa", "NestJS", "ThinkPHP", "Laravel", "ASP.NET", ".NET", "WPF", "WinForms", "Gin", "JWT", "BCrypt",
    "Swagger", "Vue", "Vue 2", "Vue 3", "Vuex", "Pinia", "React", "Angular", "Element Plus", "Element UI", "Ant Design", "Vant", "Layui",
    "Bootstrap", "Tailwind CSS", "jQuery", "uni-app", "微信小程序", "Flutter", "Android", "iOS", "Vite", "Webpack", "Axios",
    "ECharts", "Three.js", "D3.js", "Leaflet", "Nuxt", "Next.js", "Sass", "Less",
  ],
  "计算机 · 数据库与中间件": [
    "MySQL", "MySQL 8.0", "SQLite", "PostgreSQL", "Oracle", "SQL Server", "MongoDB", "Elasticsearch", "RabbitMQ", "Kafka", "H2",
    "MariaDB", "Neo4j", "HBase", "MinIO", "ZooKeeper", "Nacos",
  ],
  "计算机 · 部署与工具": [
    "Docker", "Kubernetes", "Nginx", "Tomcat", "Maven", "Gradle", "Git", "GitHub", "Gitee", "GitLab", "Linux", "Ubuntu", "CentOS", "Windows",
    "Jenkins", "npm", "JMeter", "JUnit", "Selenium", "IntelliJ IDEA", "PyCharm", "VS Code", "Visual Studio", "Eclipse", "MyEclipse",
    "Android Studio", "Xcode", "WebStorm", "CLion", "DataGrip", "GoLand", "PhpStorm", "Jupyter", "Anaconda", "Spyder", "Sublime Text",
    "Navicat", "DBeaver", "Postman", "Apifox", "Xshell", "HBuilderX", "微信开发者工具",
  ],
  "计算机 · 数据与算法": [
    "TensorFlow", "PyTorch", "Keras", "OpenCV", "YOLO", "YOLOv8", "Ultralytics", "Scikit-learn", "Pandas", "NumPy", "Matplotlib", "SciPy",
    "Hadoop", "HDFS", "Spark", "Hive", "Flink", "Kafka", "Scrapy", "Selenium", "PaddlePaddle", "飞桨", "Hugging Face", "Tableau", "Power BI",
    "Grafana",
  ],
  "电子电气与控制": [
    "Keil", "Keil MDK", "STM32", "STM32CubeIDE", "STM32CubeMX", "ESP32", "Arduino", "树莓派", "Proteus", "Multisim", "Altium Designer",
    "嘉立创 EDA", "KiCad", "Quartus", "Vivado", "Verilog", "VHDL", "LabVIEW", "博途 TIA Portal", "STEP 7", "STEP 7-Micro/WIN SMART",
    "GX Works", "GX Works2", "组态王", "MCGS", "WinCC", "CODESYS", "欧姆龙", "施耐德",
  ],
  "机械与仿真": [
    "SolidWorks", "UG NX", "UG", "Creo", "Pro/E", "CATIA", "Inventor", "AutoCAD", "CAXA", "ANSYS", "ABAQUS", "ADAMS", "COMSOL",
    "Fusion 360", "FreeCAD", "Mastercam",
  ],
  "土木建筑与地理": [
    "AutoCAD", "天正", "天正建筑", "PKPM", "盈建科 YJK", "YJK", "广联达", "Revit", "SketchUp", "Rhino", "Grasshopper", "Lumion", "Enscape",
    "D5", "D5 渲染器", "V-Ray", "3ds Max", "ArcGIS", "QGIS", "Civil 3D", "MIDAS", "Navisworks",
  ],
  "设计": [
    "Photoshop", "Illustrator", "InDesign", "Lightroom", "Adobe XD", "Dreamweaver", "CorelDRAW", "Figma", "Sketch", "Procreate", "Blender",
    "C4D", "Maya", "ZBrush", "KeyShot", "CLO 3D", "Marvelous Designer", "富怡服装 CAD", "Axure RP", "墨刀", "MasterGo", "即时设计", "Canva",
    "Krita", "GIMP", "Inkscape",
  ],
  "影视动画与游戏": [
    "Premiere", "After Effects", "DaVinci Resolve", "达芬奇", "剪映", "Final Cut Pro", "Unity", "Unreal Engine", "UE5", "Godot", "Houdini",
    "Audition", "Animate",
  ],
  "数学建模与统计": [
    "MATLAB", "Simulink", "Mathematica", "Maple", "Lingo", "SPSS", "AMOS", "Stata", "SAS", "EViews", "R", "RStudio", "Origin", "Excel",
    "Minitab", "Gurobi", "Python",
  ],
  "音乐表演": ["Cubase", "Logic Pro", "FL Studio", "Audition", "Ableton Live", "Pro Tools", "MuseScore", "Sibelius"],
  "办公与文档": ["Word", "Excel", "PowerPoint", "Visio", "WPS", "XMind", "LaTeX", "Overleaf", "Markdown", "Typora", "Notion", "Zotero"],
  "平台与服务": [
    "微信", "微信支付", "支付宝", "支付宝沙箱", "QQ", "高德地图", "百度地图", "阿里云", "腾讯云", "华为", "HarmonyOS", "鸿蒙", "钉钉", "飞书",
  ],
};
