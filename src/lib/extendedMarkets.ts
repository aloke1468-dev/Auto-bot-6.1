import type {InstrumentMeta} from '../types';

type MarketTuple = [symbol: string, name: string];

const STOCK_TUPLES: MarketTuple[] = [
  // Tech, Cloud, AI & Semiconductors
  ['AAPL', 'Apple Inc.'], ['MSFT', 'Microsoft Corp.'], ['NVDA', 'NVIDIA Corp.'], ['AMZN', 'Amazon.com Inc.'],
  ['GOOGL', 'Alphabet Class A'], ['GOOG', 'Alphabet Class C'], ['META', 'Meta Platforms'], ['TSLA', 'Tesla Inc.'],
  ['AVGO', 'Broadcom Inc.'], ['ORCL', 'Oracle Corp.'], ['AMD', 'AMD Inc.'], ['INTC', 'Intel Corp.'],
  ['QCOM', 'Qualcomm Inc.'], ['TXN', 'Texas Instruments'], ['MU', 'Micron Technology'], ['AMAT', 'Applied Materials'],
  ['LRCX', 'Lam Research'], ['KLAC', 'KLA Corp.'], ['ASML', 'ASML Holding'], ['TSM', 'Taiwan Semiconductor'],
  ['ARM', 'Arm Holdings'], ['SMCI', 'Super Micro Computer'], ['MRVL', 'Marvell Technology'], ['NXPI', 'NXP Semiconductors'],
  ['ADI', 'Analog Devices'], ['MCHP', 'Microchip Tech'], ['ON', 'ON Semiconductor'], ['MPWR', 'Monolithic Power'],
  ['SNPS', 'Synopsys Inc.'], ['CDNS', 'Cadence Design'], ['STM', 'STMicroelectronics'], ['GFS', 'GlobalFoundries'],
  ['SWKS', 'Skyworks Solutions'], ['QRVO', 'Qorvo Inc.'], ['TER', 'Teradyne Inc.'], ['ENTG', 'Entegris Inc.'],
  ['CRM', 'Salesforce Inc.'], ['ADBE', 'Adobe Inc.'], ['NOW', 'ServiceNow Inc.'], ['INTU', 'Intuit Inc.'],
  ['PLTR', 'Palantir Tech'], ['SNOW', 'Snowflake Inc.'], ['DDOG', 'Datadog Inc.'], ['MDB', 'MongoDB Inc.'],
  ['NET', 'Cloudflare Inc.'], ['CRWD', 'CrowdStrike Holdings'], ['PANW', 'Palo Alto Networks'], ['ZS', 'Zscaler Inc.'],
  ['FTNT', 'Fortinet Inc.'], ['OKTA', 'Okta Inc.'], ['S', 'SentinelOne Inc.'], ['CYBR', 'CyberArk Software'],
  ['IBM', 'IBM Corp.'], ['ACN', 'Accenture plc'], ['SAP', 'SAP SE'], ['TEAM', 'Atlassian Corp.'],
  ['WDAY', 'Workday Inc.'], ['HUBS', 'HubSpot Inc.'], ['ADSK', 'Autodesk Inc.'], ['ANSS', 'ANSYS Inc.'],
  ['DELL', 'Dell Technologies'], ['HPE', 'Hewlett Packard Ent.'], ['HPQ', 'HP Inc.'], ['WDC', 'Western Digital'],
  ['STX', 'Seagate Tech'], ['NTAP', 'NetApp Inc.'], ['PSTG', 'Pure Storage'], ['AKAM', 'Akamai Tech'],
  ['DOCU', 'DocuSign Inc.'], ['TWLO', 'Twilio Inc.'], ['ZI', 'ZoomInfo Tech'], ['ZM', 'Zoom Video'],
  ['U', 'Unity Software'], ['RBLX', 'Roblox Corp.'], ['APP', 'AppLovin Corp.'], ['TTD', 'The Trade Desk'],
  ['SHOP', 'Shopify Inc.'], ['SE', 'Sea Limited'], ['MELI', 'MercadoLibre'], ['BABA', 'Alibaba Group'],
  ['JD', 'JD.com Inc.'], ['PDD', 'PDD Holdings'], ['BIDU', 'Baidu Inc.'], ['NTES', 'NetEase Inc.'],
  ['NFLX', 'Netflix Inc.'], ['SPOT', 'Spotify Tech'], ['DIS', 'Walt Disney Co.'], ['ROKU', 'Roku Inc.'],
  ['UBER', 'Uber Technologies'], ['LYFT', 'Lyft Inc.'], ['DASH', 'DoorDash Inc.'], ['ABNB', 'Airbnb Inc.'],
  ['BKNG', 'Booking Holdings'], ['EXPE', 'Expedia Group'], ['TRIP', 'Tripadvisor Inc.'], ['EBAY', 'eBay Inc.'],
  ['ETSY', 'Etsy Inc.'], ['W', 'Wayfair Inc.'], ['CVNA', 'Carvana Co.'], ['SNAP', 'Snap Inc.'],
  ['PINS', 'Pinterest Inc.'], ['RDDT', 'Reddit Inc.'], ['DJT', 'Trump Media'], ['IAC', 'IAC Inc.'],
  ['MSTR', 'MicroStrategy'], ['COIN', 'Coinbase Global'], ['HOOD', 'Robinhood Markets'], ['RIOT', 'Riot Platforms'],
  ['MARA', 'MARA Holdings'], ['CLSK', 'CleanSpark Inc.'], ['CIFR', 'Cipher Mining'], ['HUT', 'Hut 8 Corp.'],
  ['IREN', 'Iris Energy'], ['CORZ', 'Core Scientific'], ['SOFI', 'SoFi Technologies'], ['AFRM', 'Affirm Holdings'],
  ['UPST', 'Upstart Holdings'], ['AI', 'C3.ai Inc.'], ['SOUN', 'SoundHound AI'], ['PATH', 'UiPath Inc.'],
  ['GTLB', 'GitLab Inc.'], ['CFLT', 'Confluent Inc.'], ['ESTC', 'Elastic N.V.'], ['IOT', 'Samsara Inc.'],
  ['GDDY', 'GoDaddy Inc.'], ['VRSN', 'VeriSign Inc.'], ['FFIV', 'F5 Inc.'], ['JNPR', 'Juniper Networks'],
  ['CSCO', 'Cisco Systems'], ['ANET', 'Arista Networks'], ['MSI', 'Motorola Solutions'], ['KEYS', 'Keysight Tech'],
  ['GRMN', 'Garmin Ltd.'], ['ZBRA', 'Zebra Technologies'], ['IT', 'Gartner Inc.'], ['CTSH', 'Cognizant Tech'],
  ['INFY', 'Infosys Ltd.'], ['WIT', 'Wipro Ltd.'], ['SONY', 'Sony Group'], ['TCEHY', 'Tencent Holdings'],
  ['OPEN', 'Opendoor Tech'], ['IONQ', 'IonQ Inc.'], ['RGTI', 'Rigetti Computing'], ['QBTS', 'D-Wave Quantum'],

  // EVs, Auto & Mobility
  ['RIVN', 'Rivian Automotive'], ['LCID', 'Lucid Group'], ['NIO', 'NIO Inc.'], ['XPEV', 'XPeng Inc.'],
  ['LI', 'Li Auto Inc.'], ['F', 'Ford Motor Co.'], ['GM', 'General Motors'], ['STLA', 'Stellantis N.V.'],
  ['TM', 'Toyota Motor'], ['HMC', 'Honda Motor'], ['RACE', 'Ferrari N.V.'], ['MBLY', 'Mobileye Global'],
  ['APTV', 'Aptiv plc'], ['BWA', 'BorgWarner Inc.'], ['AZO', 'AutoZone Inc.'], ['ORLY', 'O’Reilly Auto'],
  ['KMX', 'CarMax Inc.'], ['PAG', 'Penske Automotive'], ['AN', 'AutoNation Inc.'],

  // Financials, Banks, Payments & Insurers
  ['BRK-B', 'Berkshire Hathaway B'], ['JPM', 'JPMorgan Chase'], ['BAC', 'Bank of America'], ['WFC', 'Wells Fargo'],
  ['C', 'Citigroup Inc.'], ['GS', 'Goldman Sachs'], ['MS', 'Morgan Stanley'], ['BLK', 'BlackRock Inc.'],
  ['SCHW', 'Charles Schwab'], ['AXP', 'American Express'], ['V', 'Visa Inc.'], ['MA', 'Mastercard Inc.'],
  ['PYPL', 'PayPal Holdings'], ['SQ', 'Block Inc.'], ['FI', 'Fiserv Inc.'], ['FIS', 'Fidelity Nat. Info'],
  ['GPN', 'Global Payments'], ['ADYEY', 'Adyen N.V.'], ['USB', 'U.S. Bancorp'], ['PNC', 'PNC Financial'],
  ['TFC', 'Truist Financial'], ['COF', 'Capital One'], ['DFS', 'Discover Financial'], ['SYF', 'Synchrony Financial'],
  ['BK', 'BNY Mellon'], ['STT', 'State Street'], ['NTRS', 'Northern Trust'], ['TROW', 'T. Rowe Price'],
  ['KKR', 'KKR & Co.'], ['BX', 'Blackstone Inc.'], ['APO', 'Apollo Global'], ['CG', 'Carlyle Group'],
  ['ICE', 'Intercontinental Ex.'], ['CME', 'CME Group'], ['NDAQ', 'Nasdaq Inc.'], ['CBOE', 'Cboe Global'],
  ['SPGI', 'S&P Global'], ['MCO', 'Moody’s Corp.'], ['MSCI', 'MSCI Inc.'], ['CB', 'Chubb Limited'],
  ['PGR', 'Progressive Corp.'], ['TRV', 'Travelers Companies'], ['ALL', 'Allstate Corp.'], ['MET', 'MetLife Inc.'],
  ['PRU', 'Prudential Financial'], ['AFL', 'Aflac Inc.'], ['AIG', 'American Intl. Group'], ['HIG', 'Hartford Financial'],
  ['MMC', 'Marsh McLennan'], ['AON', 'Aon plc'], ['AJG', 'Arthur J. Gallagher'], ['NU', 'Nu Holdings'],
  ['HSBC', 'HSBC Holdings'], ['RY', 'Royal Bank Canada'], ['TD', 'TD Bank'], ['UBS', 'UBS Group'],
  ['DB', 'Deutsche Bank'], ['BCS', 'Barclays plc'], ['HDB', 'HDFC Bank'], ['IBN', 'ICICI Bank'],

  // Healthcare, Pharma & Biotech
  ['LLY', 'Eli Lilly'], ['NVO', 'Novo Nordisk'], ['JNJ', 'Johnson & Johnson'], ['UNH', 'UnitedHealth Group'],
  ['ABBV', 'AbbVie Inc.'], ['MRK', 'Merck & Co.'], ['PFE', 'Pfizer Inc.'], ['TMO', 'Thermo Fisher'],
  ['ABT', 'Abbott Laboratories'], ['DHR', 'Danaher Corp.'], ['BMY', 'Bristol-Myers Squibb'], ['AMGN', 'Amgen Inc.'],
  ['GILD', 'Gilead Sciences'], ['VRTX', 'Vertex Pharma'], ['REGN', 'Regeneron Pharma'], ['ISRG', 'Intuitive Surgical'],
  ['SYK', 'Stryker Corp.'], ['BSX', 'Boston Scientific'], ['MDT', 'Medtronic plc'], ['EW', 'Edwards Lifesciences'],
  ['BDX', 'Becton Dickinson'], ['ZBH', 'Zimmer Biomet'], ['ELV', 'Elevance Health'], ['CI', 'The Cigna Group'],
  ['CVS', 'CVS Health'], ['HUM', 'Humana Inc.'], ['CNC', 'Centene Corp.'], ['MOH', 'Molina Healthcare'],
  ['HCA', 'HCA Healthcare'], ['MCK', 'McKesson Corp.'], ['CAH', 'Cardinal Health'], ['COR', 'Cencora Inc.'],
  ['BIIB', 'Biogen Inc.'], ['MRNA', 'Moderna Inc.'], ['BNTX', 'BioNTech SE'], ['ILMN', 'Illumina Inc.'],
  ['IQV', 'IQVIA Holdings'], ['A', 'Agilent Technologies'], ['DXCM', 'DexCom Inc.'], ['PODD', 'Insulet Corp.'],
  ['ALGN', 'Align Technology'], ['IDXX', 'IDEXX Laboratories'], ['MTD', 'Mettler-Toledo'], ['ZTS', 'Zoetis Inc.'],
  ['GEHC', 'GE HealthCare'], ['SNY', 'Sanofi'], ['GSK', 'GSK plc'], ['AZN', 'AstraZeneca'],
  ['NVS', 'Novartis AG'], ['TAK', 'Takeda Pharma'], ['HIMS', 'Hims & Hers Health'], ['VKTX', 'Viking Therapeutics'],

  // Consumer, Retail, Food & Travel
  ['WMT', 'Walmart Inc.'], ['COST', 'Costco Wholesale'], ['TGT', 'Target Corp.'], ['HD', 'Home Depot'],
  ['LOW', 'Lowe’s Companies'], ['PG', 'Procter & Gamble'], ['KO', 'Coca-Cola Co.'], ['PEP', 'PepsiCo Inc.'],
  ['PM', 'Philip Morris'], ['MO', 'Altria Group'], ['MDLZ', 'Mondelez Intl.'], ['KHC', 'Kraft Heinz'],
  ['GIS', 'General Mills'], ['K', 'Kellanova'], ['HSY', 'Hershey Co.'], ['STZ', 'Constellation Brands'],
  ['TAP', 'Molson Coors'], ['BUD', 'AB InBev'], ['DEO', 'Diageo plc'], ['MNST', 'Monster Beverage'],
  ['CELH', 'Celsius Holdings'], ['SBUX', 'Starbucks Corp.'], ['MCD', 'McDonald’s Corp.'], ['CMG', 'Chipotle Mexican'],
  ['YUM', 'Yum! Brands'], ['DPZ', 'Domino’s Pizza'], ['DRI', 'Darden Restaurants'], ['QSR', 'Restaurant Brands'],
  ['CAVA', 'CAVA Group'], ['WING', 'Wingstop Inc.'], ['SHAK', 'Shake Shack'], ['NKE', 'Nike Inc.'],
  ['LULU', 'Lululemon Athletica'], ['DECK', 'Deckers Outdoor'], ['CROX', 'Crocs Inc.'], ['ONON', 'On Holding'],
  ['TJX', 'TJX Companies'], ['ROST', 'Ross Stores'], ['DG', 'Dollar General'], ['DLTR', 'Dollar Tree'],
  ['KR', 'Kroger Co.'], ['SYY', 'Sysco Corp.'], ['EL', 'Estee Lauder'], ['CL', 'Colgate-Palmolive'],
  ['KMB', 'Kimberly-Clark'], ['CHD', 'Church & Dwight'], ['ULTA', 'Ulta Beauty'], ['RL', 'Ralph Lauren'],
  ['TPR', 'Tapestry Inc.'], ['LVS', 'Las Vegas Sands'], ['MGM', 'MGM Resorts'], ['WYNN', 'Wynn Resorts'],
  ['MAR', 'Marriott Intl.'], ['HLT', 'Hilton Worldwide'], ['RCL', 'Royal Caribbean'], ['CCL', 'Carnival Corp.'],
  ['NCLH', 'Norwegian Cruise'], ['DAL', 'Delta Air Lines'], ['UAL', 'United Airlines'], ['AAL', 'American Airlines'],
  ['LUV', 'Southwest Airlines'], ['ALK', 'Alaska Air Group'], ['GME', 'GameStop Corp.'], ['AMC', 'AMC Entertainment'],

  // Energy, Utilities, Mining & Materials
  ['XOM', 'Exxon Mobil'], ['CVX', 'Chevron Corp.'], ['COP', 'ConocoPhillips'], ['EOG', 'EOG Resources'],
  ['SLB', 'SLB (Schlumberger)'], ['OXY', 'Occidental Petroleum'], ['MPC', 'Marathon Petroleum'], ['PSX', 'Phillips 66'],
  ['VLO', 'Valero Energy'], ['HES', 'Hess Corp.'], ['DVN', 'Devon Energy'], ['FANG', 'Diamondback Energy'],
  ['HAL', 'Halliburton Co.'], ['BKR', 'Baker Hughes'], ['KMI', 'Kinder Morgan'], ['WMB', 'Williams Companies'],
  ['OKE', 'ONEOK Inc.'], ['TRGP', 'Targa Resources'], ['LNG', 'Cheniere Energy'], ['BP', 'BP plc'],
  ['SHEL', 'Shell plc'], ['TTE', 'TotalEnergies'], ['ENB', 'Enbridge Inc.'], ['CNQ', 'Canadian Natural'],
  ['NEE', 'NextEra Energy'], ['DUK', 'Duke Energy'], ['SO', 'Southern Company'], ['D', 'Dominion Energy'],
  ['AEP', 'American Electric'], ['SRE', 'Sempra'], ['EXC', 'Exelon Corp.'], ['XEL', 'Xcel Energy'],
  ['PCG', 'PG&E Corp.'], ['ED', 'Consolidated Edison'], ['CEG', 'Constellation Energy'], ['VST', 'Vistra Corp.'],
  ['NRG', 'NRG Energy'], ['ENPH', 'Enphase Energy'], ['FSLR', 'First Solar'], ['RUN', 'Sunrun Inc.'],
  ['CCJ', 'Cameco Corp.'], ['OKLO', 'Oklo Inc.'], ['SMR', 'NuScale Power'], ['FCX', 'Freeport-McMoRan'],
  ['NEM', 'Newmont Corp.'], ['GOLD', 'Barrick Gold'], ['AEM', 'Agnico Eagle'], ['WPM', 'Wheaton Precious'],
  ['FNV', 'Franco-Nevada'], ['RGLD', 'Royal Gold'], ['PAAS', 'Pan American Silver'], ['HL', 'Hecla Mining'],
  ['AG', 'First Majestic Silver'], ['BHP', 'BHP Group'], ['RIO', 'Rio Tinto'], ['VALE', 'Vale S.A.'],
  ['SCCO', 'Southern Copper'], ['AA', 'Alcoa Corp.'], ['NUE', 'Nucor Corp.'], ['STLD', 'Steel Dynamics'],
  ['CLF', 'Cleveland-Cliffs'], ['X', 'U.S. Steel'], ['LIN', 'Linde plc'], ['APD', 'Air Products'],
  ['SHW', 'Sherwin-Williams'], ['DD', 'DuPont de Nemours'], ['DOW', 'Dow Inc.'], ['LYB', 'LyondellBasell'],
  ['PPG', 'PPG Industries'], ['ECL', 'Ecolab Inc.'], ['ALB', 'Albemarle Corp.'], ['SQM', 'Soc. Quimica'],

  // Industrials, Aerospace, Defense, Telecom & REITs
  ['CAT', 'Caterpillar Inc.'], ['DE', 'Deere & Co.'], ['HON', 'Honeywell Intl.'], ['GE', 'GE Aerospace'],
  ['GEV', 'GE Vernova'], ['BA', 'Boeing Co.'], ['RTX', 'RTX Corp.'], ['LMT', 'Lockheed Martin'],
  ['NOC', 'Northrop Grumman'], ['GD', 'General Dynamics'], ['LHX', 'L3Harris Tech'], ['TDG', 'TransDigm Group'],
  ['TXT', 'Textron Inc.'], ['RKLB', 'Rocket Lab'], ['ASTS', 'AST SpaceMobile'], ['UNP', 'Union Pacific'],
  ['CSX', 'CSX Corp.'], ['NSC', 'Norfolk Southern'], ['UPS', 'United Parcel Service'], ['FDX', 'FedEx Corp.'],
  ['ETN', 'Eaton Corp.'], ['EMR', 'Emerson Electric'], ['PH', 'Parker-Hannifin'], ['ROK', 'Rockwell Automation'],
  ['ITW', 'Illinois Tool Works'], ['CMI', 'Cummins Inc.'], ['URI', 'United Rentals'], ['MMM', '3M Company'],
  ['WM', 'Waste Management'], ['RSG', 'Republic Services'], ['CTAS', 'Cintas Corp.'], ['FAST', 'Fastenal Co.'],
  ['ADP', 'ADP Inc.'], ['PAYX', 'Paychex Inc.'], ['JCI', 'Johnson Controls'], ['CARR', 'Carrier Global'],
  ['OTIS', 'Otis Worldwide'], ['TT', 'Trane Technologies'], ['PWR', 'Quanta Services'], ['VRT', 'Vertiv Holdings'],
  ['T', 'AT&T Inc.'], ['VZ', 'Verizon Comm.'], ['TMUS', 'T-Mobile US'], ['CMCSA', 'Comcast Corp.'],
  ['CHTR', 'Charter Comm.'], ['AMT', 'American Tower'], ['CCI', 'Crown Castle'], ['PLD', 'Prologis Inc.'],
  ['EQIX', 'Equinix Inc.'], ['DLR', 'Digital Realty'], ['O', 'Realty Income'], ['SPG', 'Simon Property'],
  ['WELL', 'Welltower Inc.'], ['VICI', 'VICI Properties'], ['PSA', 'Public Storage'], ['EXR', 'Extra Space Storage'],

  // Major ETFs (Equity, Sector, Bond, Crypto Spot, Leveraged & International)
  ['SPY', 'SPDR S&P 500 ETF'], ['VOO', 'Vanguard S&P 500'], ['IVV', 'iShares Core S&P 500'], ['QQQ', 'Invesco Nasdaq 100'],
  ['QQQM', 'Invesco Nasdaq 100 M'], ['IWM', 'iShares Russell 2000'], ['DIA', 'SPDR Dow Jones'], ['VTI', 'Vanguard Total Stock'],
  ['VXUS', 'Vanguard Intl. Stock'], ['EEM', 'iShares Emerging Mkts'], ['EFA', 'iShares EAFE'], ['FXI', 'iShares China Large'],
  ['KWEB', 'KraneShares China Net'], ['EWJ', 'iShares MSCI Japan'], ['EWZ', 'iShares MSCI Brazil'], ['INDA', 'iShares MSCI India'],
  ['EWG', 'iShares Germany'], ['EWU', 'iShares UK'], ['SMH', 'VanEck Semiconductor'], ['SOXX', 'iShares Semiconductor'],
  ['XLK', 'Tech Select Sector'], ['XLF', 'Financial Select'], ['XLE', 'Energy Select'], ['XLV', 'Health Care Select'],
  ['XLI', 'Industrial Select'], ['XLY', 'Consumer Discret.'], ['XLP', 'Consumer Staples'], ['XLU', 'Utilities Select'],
  ['XLB', 'Materials Select'], ['XLRE', 'Real Estate Select'], ['XLC', 'Comm. Services'], ['ARKK', 'ARK Innovation ETF'],
  ['ARKG', 'ARK Genomic ETF'], ['XBI', 'SPDR Biotech ETF'], ['IBB', 'iShares Biotech ETF'], ['KRE', 'Regional Banking'],
  ['XOP', 'Oil & Gas Exploration'], ['GDX', 'VanEck Gold Miners'], ['GDXJ', 'VanEck Jr. Miners'], ['SIL', 'Global X Silver Miners'],
  ['URA', 'Global X Uranium'], ['TAN', 'Invesco Solar ETF'], ['ICLN', 'iShares Clean Energy'], ['JETS', 'U.S. Global Jets'],
  ['GLD', 'SPDR Gold Shares'], ['IAU', 'iShares Gold Trust'], ['SLV', 'iShares Silver Trust'], ['USO', 'U.S. Oil Fund'],
  ['UNG', 'U.S. Natural Gas'], ['DBA', 'Invesco Agriculture'], ['TLT', 'iShares 20+ Yr Bond'], ['IEF', 'iShares 7-10 Yr Bond'],
  ['SHY', 'iShares 1-3 Yr Bond'], ['HYG', 'iShares High Yield'], ['LQD', 'iShares IG Corp Bond'], ['AGG', 'iShares Core US Agg'],
  ['BND', 'Vanguard Total Bond'], ['TIP', 'iShares TIPS Bond'], ['IBIT', 'iShares Bitcoin Trust'], ['FBTC', 'Fidelity Wise Bitcoin'],
  ['ETHA', 'iShares Ethereum Trust'], ['BITO', 'ProShares Bitcoin ETF'], ['TQQQ', 'ProShares UltraPro QQQ'], ['SQQQ', 'UltraPro Short QQQ'],
  ['SOXL', 'Direxion Semi Bull 3x'], ['SOXS', 'Direxion Semi Bear 3x'], ['UPRO', 'UltraPro S&P 500 3x'], ['SPXU', 'UltraPro Short S&P'],
  ['UVXY', 'ProShares Ultra VIX'], ['SCHD', 'Schwab US Dividend'], ['JEPI', 'JPMorgan Equity Prem'], ['VIG', 'Vanguard Div. Apprec.'],
];

const FOREX_TUPLES: MarketTuple[] = [
  ['EURUSD=X', 'EUR / USD'], ['GBPUSD=X', 'GBP / USD'], ['USDJPY=X', 'USD / JPY'], ['USDCHF=X', 'USD / CHF'],
  ['AUDUSD=X', 'AUD / USD'], ['USDCAD=X', 'USD / CAD'], ['NZDUSD=X', 'NZD / USD'], ['EURGBP=X', 'EUR / GBP'],
  ['EURJPY=X', 'EUR / JPY'], ['GBPJPY=X', 'GBP / JPY'], ['EURCHF=X', 'EUR / CHF'], ['EURAUD=X', 'EUR / AUD'],
  ['EURCAD=X', 'EUR / CAD'], ['EURNZD=X', 'EUR / NZD'], ['GBPAUD=X', 'GBP / AUD'], ['GBPCAD=X', 'GBP / CAD'],
  ['GBPCHF=X', 'GBP / CHF'], ['GBPNZD=X', 'GBP / NZD'], ['AUDJPY=X', 'AUD / JPY'], ['AUDCAD=X', 'AUD / CAD'],
  ['AUDCHF=X', 'AUD / CHF'], ['AUDNZD=X', 'AUD / NZD'], ['CADJPY=X', 'CAD / JPY'], ['CADCHF=X', 'CAD / CHF'],
  ['CHFJPY=X', 'CHF / JPY'], ['NZDJPY=X', 'NZD / JPY'], ['NZDCAD=X', 'NZD / CAD'], ['NZDCHF=X', 'NZD / CHF'],
  ['USDINR=X', 'USD / INR'], ['USDSGD=X', 'USD / SGD'], ['USDHKD=X', 'USD / HKD'], ['USDCNY=X', 'USD / CNY'],
  ['USDKRW=X', 'USD / KRW'], ['USDTWD=X', 'USD / TWD'], ['USDMXN=X', 'USD / MXN'], ['USDBRL=X', 'USD / BRL'],
  ['USDZAR=X', 'USD / ZAR'], ['USDTRY=X', 'USD / TRY'], ['USDSEK=X', 'USD / SEK'], ['USDNOK=X', 'USD / NOK'],
  ['USDDKK=X', 'USD / DKK'], ['USDPLN=X', 'USD / PLN'], ['USDHUF=X', 'USD / HUF'], ['USDCZK=X', 'USD / CZK'],
  ['USDTHB=X', 'USD / THB'], ['USDIDR=X', 'USD / IDR'], ['USDPHP=X', 'USD / PHP'], ['USDMYR=X', 'USD / MYR'],
  ['USDSAR=X', 'USD / SAR'], ['USDAED=X', 'USD / AED'], ['EURINR=X', 'EUR / INR'], ['GBPINR=X', 'GBP / INR'],
  ['EURSEK=X', 'EUR / SEK'], ['EURNOK=X', 'EUR / NOK'], ['EURPLN=X', 'EUR / PLN'], ['EURTRY=X', 'EUR / TRY'],
  ['EURSGD=X', 'EUR / SGD'], ['GBPSGD=X', 'GBP / SGD'],
];

const COMMODITY_TUPLES: MarketTuple[] = [
  ['GC=F', 'Gold Futures'], ['SI=F', 'Silver Futures'], ['PL=F', 'Platinum Futures'], ['PA=F', 'Palladium Futures'],
  ['HG=F', 'Copper Futures'], ['CL=F', 'Crude Oil WTI'], ['BZ=F', 'Brent Crude Oil'], ['NG=F', 'Natural Gas'],
  ['RB=F', 'RBOB Gasoline'], ['HO=F', 'Heating Oil'], ['ZC=F', 'Corn Futures'], ['ZW=F', 'Wheat Futures'],
  ['ZS=F', 'Soybean Futures'], ['ZL=F', 'Soybean Oil'], ['ZM=F', 'Soybean Meal'], ['KC=F', 'Coffee Futures'],
  ['SB=F', 'Sugar #11'], ['CC=F', 'Cocoa Futures'], ['CT=F', 'Cotton Futures'], ['OJ=F', 'Orange Juice'],
  ['LE=F', 'Live Cattle'], ['HE=F', 'Lean Hogs'], ['GF=F', 'Feeder Cattle'], ['LBR=F', 'Lumber Futures'],
  ['ALI=F', 'Aluminum Futures'],
];

const INDEX_TUPLES: MarketTuple[] = [
  ['^GSPC', 'S&P 500 Index'], ['^IXIC', 'Nasdaq Composite'], ['^NDX', 'Nasdaq 100 Index'], ['^DJI', 'Dow Jones 30'],
  ['^RUT', 'Russell 2000'], ['^VIX', 'CBOE Volatility (VIX)'], ['^FTSE', 'FTSE 100 (UK)'], ['^GDAXI', 'DAX 40 (Germany)'],
  ['^FCHI', 'CAC 40 (France)'], ['^STOXX50E', 'Euro Stoxx 50'], ['^N225', 'Nikkei 225 (Japan)'], ['^HSI', 'Hang Seng (HK)'],
  ['000001.SS', 'Shanghai Composite'], ['^NSEI', 'Nifty 50 (India)'], ['^BSESN', 'Sensex (India)'], ['^KS11', 'KOSPI (Korea)'],
  ['^TWII', 'Taiwan Weighted'], ['^AXJO', 'ASX 200 (Australia)'], ['^GSPTSE', 'S&P/TSX (Canada)'], ['^BVSP', 'Bovespa (Brazil)'],
  ['^MXX', 'IPC Mexico'], ['^STI', 'Straits Times (SG)'], ['^SSMI', 'SMI (Switzerland)'], ['^IBEX', 'IBEX 35 (Spain)'],
  ['DX-Y.NYB', 'US Dollar Index (DXY)'], ['^TNX', 'US 10Y Yield'], ['^TYX', 'US 30Y Yield'], ['^FVX', 'US 5Y Yield'],
];

const seen = new Set<string>();
function build(tuples: MarketTuple[], category: InstrumentMeta['category'], unit: string): InstrumentMeta[] {
  const out: InstrumentMeta[] = [];
  for (const [symbol, name] of tuples) {
    if (seen.has(symbol)) continue;
    seen.add(symbol);
    out.push({
      symbol,
      name,
      category,
      provider: 'yahoo',
      yahooSymbol: symbol,
      unit,
    });
  }
  return out;
}

export const EXTENDED_YAHOO_MARKETS: InstrumentMeta[] = [
  ...build(FOREX_TUPLES, 'forex', 'units'),
  ...build(COMMODITY_TUPLES, 'metals', 'ct'),
  ...build(INDEX_TUPLES, 'indices', 'pts'),
  ...build(STOCK_TUPLES, 'stocks', 'shares'),
];
