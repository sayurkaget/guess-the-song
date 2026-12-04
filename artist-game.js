(function (root) {
  'use strict';

  const norm = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’ʼ`´.]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const slugify = (s) => norm(s).replace(/ /g, '-');

  const COUNTRY_NAMES = {
    US: 'USA',
    UK: 'UK',
    CA: 'Canada',
    AU: 'Australia',
    SE: 'Sweden',
    FR: 'France',
    IE: 'Ireland',
    BB: 'Barbados',
    CO: 'Colombia',
    PR: 'Puerto Rico',
    MX: 'Mexico',
    AR: 'Argentina',
    NZ: 'New Zealand',
    NO: 'Norway',
    DK: 'Denmark',
    JM: 'Jamaica',
    NL: 'Netherlands',
    DE: 'Germany',
    BE: 'Belgium',
    ES: 'Spain',
    IT: 'Italy',
    FI: 'Finland',
    KR: 'South Korea',
    JP: 'Japan',
    IN: 'India',
    TH: 'Thailand',
    ID: 'Indonesia',
    PH: 'Philippines',
    IS: 'Iceland',
    TT: 'Trinidad',
    ZA: 'South Africa',
    NG: 'Nigeria'
  };

  /**
   * 530 iconic global artists present in songs.js.
   * Columns: [name, debutYear, type ('Solo'|'Duo'|'Group'), membersCount, gender ('Male'|'Female'|'Mixed'), genre, countryCode, continent, rank]
   */
  const RAW_ROSTER = [
    ['The Weeknd', 2011, 'Solo', 1, 'Male', 'R&B', 'CA', 'North America', 1],
    ['Drake', 2009, 'Solo', 1, 'Male', 'Hip-hop', 'CA', 'North America', 2],
    ['Taylor Swift', 2006, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 3],
    ['Bad Bunny', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'PR', 'Latin America', 4],
    ['Justin Bieber', 2009, 'Solo', 1, 'Male', 'Pop', 'CA', 'North America', 5],
    ['Ariana Grande', 2013, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 6],
    ['Kanye West', 2004, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 7],
    ['Travis Scott', 2014, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 8],
    ['Eminem', 1999, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 9],
    ['Ed Sheeran', 2011, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 10],
    ['Rihanna', 2005, 'Solo', 1, 'Female', 'Pop', 'BB', 'North America', 11],
    ['Bruno Mars', 2010, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 12],
    ['Billie Eilish', 2016, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 13],
    ['Kendrick Lamar', 2011, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 14],
    ['BTS', 2013, 'Group', 7, 'Male', 'Pop', 'KR', 'Asia', 15],
    ['Post Malone', 2015, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 16],
    ['J Balvin', 2010, 'Solo', 1, 'Male', 'Pop', 'CO', 'Latin America', 17],
    ['Future', 2011, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 18],
    ['Ozuna', 2016, 'Solo', 1, 'Male', 'Pop', 'PR', 'Latin America', 19],
    ['Coldplay', 2000, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 20],
    ['Juice WRLD', 2017, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 21],
    ['Chris Brown', 2005, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 22],
    ['David Guetta', 2002, 'Solo', 1, 'Male', 'Electronic', 'FR', 'Europe', 23],
    ['Lana Del Rey', 2011, 'Solo', 1, 'Female', 'Indie', 'US', 'North America', 24],
    ['Nicki Minaj', 2010, 'Solo', 1, 'Female', 'Hip-hop', 'TT', 'North America', 25],
    ['Dua Lipa', 2015, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 26],
    ['Anuel AA', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'PR', 'Latin America', 27],
    ['Daddy Yankee', 2004, 'Solo', 1, 'Male', 'Hip-hop', 'PR', 'Latin America', 28],
    ['Rauw Alejandro', 2016, 'Solo', 1, 'Male', 'Pop', 'PR', 'Latin America', 29],
    ['Lil Wayne', 1999, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 30],
    ['Imagine Dragons', 2012, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 31],
    ['XXXTENTACION', 2017, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 32],
    ['SZA', 2014, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 33],
    ['Karol G', 2014, 'Solo', 1, 'Female', 'Pop', 'CO', 'Latin America', 34],
    ['Arijit Singh', 2011, 'Solo', 1, 'Male', 'Pop', 'IN', 'Asia', 35],
    ['21 Savage', 2015, 'Solo', 1, 'Male', 'Hip-hop', 'UK', 'Europe', 36],
    ['Lady Gaga', 2008, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 37],
    ['Maroon 5', 2002, 'Group', 5, 'Male', 'Pop', 'US', 'North America', 38],
    ['Lil Baby', 2017, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 39],
    ['Khalid', 2016, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 40],
    ['Beyoncé', 2003, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 41],
    ['Maluma', 2012, 'Solo', 1, 'Male', 'Pop', 'CO', 'Latin America', 42],
    ['Feid', 2015, 'Solo', 1, 'Male', 'Pop', 'CO', 'Latin America', 43],
    ['Calvin Harris', 2007, 'Solo', 1, 'Male', 'Electronic', 'UK', 'Europe', 44],
    ['Linkin Park', 2000, 'Group', 6, 'Mixed', 'Rock', 'US', 'North America', 45],
    ['Myke Towers', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'PR', 'Latin America', 46],
    ['Peso Pluma', 2020, 'Solo', 1, 'Male', 'Pop', 'MX', 'Latin America', 47],
    ['Shakira', 1995, 'Solo', 1, 'Female', 'Pop', 'CO', 'Latin America', 48],
    ['J. Cole', 2011, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 49],
    ['Morgan Wallen', 2016, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 50],
    ['Lil Uzi Vert', 2015, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 51],
    ['Sia', 2000, 'Solo', 1, 'Female', 'Pop', 'AU', 'Oceania', 52],
    ['Olivia Rodrigo', 2021, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 53],
    ['Doja Cat', 2018, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 54],
    ['Young Thug', 2013, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 55],
    ['Pritam', 2001, 'Solo', 1, 'Male', 'Pop', 'IN', 'Asia', 56],
    ['Harry Styles', 2017, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 57],
    ['Farruko', 2010, 'Solo', 1, 'Male', 'Pop', 'PR', 'Latin America', 58],
    ['Shawn Mendes', 2014, 'Solo', 1, 'Male', 'Pop', 'CA', 'North America', 59],
    ['Fuerza Regida', 2018, 'Group', 5, 'Male', 'Pop', 'MX', 'Latin America', 60],
    ['Queen', 1973, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 61],
    ['Katy Perry', 2008, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 62],
    ['Sam Smith', 2013, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 63],
    ['One Direction', 2011, 'Group', 5, 'Male', 'Pop', 'UK', 'Europe', 64],
    ['Metro Boomin', 2013, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 65],
    ['Adele', 2008, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 66],
    ['Arctic Monkeys', 2006, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 67],
    ['Gunna', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 68],
    ['Michael Jackson', 1972, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 69],
    ['Tyler, The Creator', 2009, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 70],
    ['Selena Gomez', 2009, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 71],
    ['Pitbull', 2004, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 72],
    ['The Beatles', 1962, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 73],
    ['Playboi Carti', 2017, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 74],
    ['Sabrina Carpenter', 2015, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 75],
    ['Halsey', 2014, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 76],
    ['Wiz Khalifa', 2008, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 77],
    ['Frank Ocean', 2011, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 78],
    ['JAY-Z', 1996, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 79],
    ['A$AP Rocky', 2011, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 80],
    ['Miley Cyrus', 2007, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 81],
    ['The Chainsmokers', 2012, 'Duo', 2, 'Male', 'Electronic', 'US', 'North America', 82],
    ['Marshmello', 2015, 'Solo', 1, 'Male', 'Electronic', 'US', 'North America', 83],
    ['Twenty One Pilots', 2009, 'Duo', 2, 'Male', 'Indie', 'US', 'North America', 84],
    ['Cardi B', 2017, 'Solo', 1, 'Female', 'Hip-hop', 'US', 'North America', 85],
    ['Red Hot Chili Peppers', 1984, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 86],
    ['Camila Cabello', 2017, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 87],
    ['$uicideboy$', 2014, 'Duo', 2, 'Male', 'Hip-hop', 'US', 'North America', 88],
    ['OneRepublic', 2007, 'Group', 5, 'Male', 'Pop', 'US', 'North America', 89],
    ['Don Toliver', 2018, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 90],
    ['50 Cent', 2003, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 91],
    ['Avicii', 2011, 'Solo', 1, 'Male', 'Electronic', 'SE', 'Europe', 92],
    ['Snoop Dogg', 1993, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 93],
    ['Diplo', 2004, 'Solo', 1, 'Male', 'Electronic', 'US', 'North America', 94],
    ['Mac Miller', 2010, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 95],
    ['Zach Bryan', 2019, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 96],
    ['The Neighbourhood', 2012, 'Group', 5, 'Male', 'Indie', 'US', 'North America', 97],
    ['DaBaby', 2019, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 98],
    ['Tate McRae', 2019, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 99],
    ['Luke Combs', 2016, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 100],
    ['Kygo', 2014, 'Solo', 1, 'Male', 'Electronic', 'NO', 'Europe', 101],
    ['Elton John', 1969, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 102],
    ['Akon', 2004, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 103],
    ['Metallica', 1983, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 104],
    ['Kali Uchis', 2015, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 105],
    ['Lil Peep', 2015, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 106],
    ['Trippie Redd', 2017, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 107],
    ['Usher', 1994, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 108],
    ['Sean Paul', 2000, 'Solo', 1, 'Male', 'Pop', 'JM', 'North America', 109],
    ['Justin Timberlake', 2002, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 110],
    ['Charlie Puth', 2015, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 111],
    ['Tiësto', 2001, 'Solo', 1, 'Male', 'Electronic', 'NL', 'Europe', 112],
    ['Kodak Black', 2014, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 113],
    ['Jason Derulo', 2009, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 114],
    ['Daft Punk', 1997, 'Duo', 2, 'Male', 'Electronic', 'FR', 'Europe', 115],
    ['BLACKPINK', 2016, 'Group', 4, 'Female', 'Pop', 'KR', 'Asia', 116],
    ['Bebe Rexha', 2015, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 117],
    ['Demi Lovato', 2008, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 118],
    ['AC/DC', 1975, 'Group', 5, 'Male', 'Rock', 'AU', 'Oceania', 119],
    ['Radiohead', 1992, 'Group', 5, 'Male', 'Indie', 'UK', 'Europe', 120],
    ['Fleetwood Mac', 1968, 'Group', 5, 'Mixed', 'Rock', 'UK', 'Europe', 121],
    ['Ellie Goulding', 2010, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 122],
    ['Black Eyed Peas', 1998, 'Group', 4, 'Mixed', 'Pop', 'US', 'North America', 123],
    ['A Boogie Wit da Hoodie', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 124],
    ['Shreya Ghoshal', 2002, 'Solo', 1, 'Female', 'Pop', 'IN', 'Asia', 125],
    ['Hozier', 2013, 'Solo', 1, 'Male', 'Indie', 'IE', 'Europe', 126],
    ['Daniel Caesar', 2014, 'Solo', 1, 'Male', 'R&B', 'CA', 'North America', 127],
    ['Alan Walker', 2015, 'Solo', 1, 'Male', 'Electronic', 'NO', 'Europe', 128],
    ['Flo Rida', 2007, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 129],
    ['Britney Spears', 1998, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 130],
    ['A.R. Rahman', 1992, 'Solo', 1, 'Male', 'Pop', 'IN', 'Asia', 131],
    ['Nirvana', 1989, 'Group', 3, 'Male', 'Rock', 'US', 'North America', 132],
    ['P!nk', 2000, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 133],
    ['Tory Lanez', 2015, 'Solo', 1, 'Male', 'R&B', 'CA', 'North America', 134],
    ['Big Sean', 2011, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 135],
    ['James Arthur', 2012, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 136],
    ['Pop Smoke', 2019, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 137],
    ['DJ Snake', 2013, 'Solo', 1, 'Male', 'Electronic', 'FR', 'Europe', 138],
    ['Pharrell Williams', 2003, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 139],
    ['Swae Lee', 2014, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 140],
    ['Green Day', 1990, 'Group', 3, 'Male', 'Rock', 'US', 'North America', 141],
    ['The Kid LAROI', 2018, 'Solo', 1, 'Male', 'Hip-hop', 'AU', 'Oceania', 142],
    ['Bizarrap', 2019, 'Solo', 1, 'Male', 'Electronic', 'AR', 'Latin America', 143],
    ['Stray Kids', 2018, 'Group', 8, 'Male', 'Pop', 'KR', 'Asia', 144],
    ['Tame Impala', 2010, 'Solo', 1, 'Male', 'Indie', 'AU', 'Oceania', 145],
    ['Migos', 2013, 'Group', 3, 'Male', 'Hip-hop', 'US', 'North America', 146],
    ['Ne-Yo', 2006, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 147],
    ['Kid Cudi', 2008, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 148],
    ['Polo G', 2018, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 149],
    ['PARTYNEXTDOOR', 2013, 'Solo', 1, 'Male', 'R&B', 'CA', 'North America', 150],
    ['Charli XCX', 2012, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 151],
    ['Noah Kahan', 2017, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 152],
    ['Zara Larsson', 2013, 'Solo', 1, 'Female', 'Pop', 'SE', 'Europe', 153],
    ['Joji', 2017, 'Solo', 1, 'Male', 'R&B', 'JP', 'Asia', 154],
    ['ROSALÍA', 2017, 'Solo', 1, 'Female', 'Pop', 'ES', 'Europe', 155],
    ['Bob Marley', 1965, 'Solo', 1, 'Male', 'Pop', 'JM', 'North America', 156],
    ['Gorillaz', 2001, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 157],
    ['Fall Out Boy', 2003, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 158],
    ['Panic! At The Disco', 2005, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 159],
    ['2Pac', 1991, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 160],
    ['Bryson Tiller', 2015, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 161],
    ['Lewis Capaldi', 2017, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 162],
    ["Guns N' Roses", 1987, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 163],
    ['Cigarettes After Sex', 2012, 'Group', 3, 'Male', 'Indie', 'US', 'North America', 164],
    ['Brent Faiyaz', 2016, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 165],
    ['Mariah Carey', 1990, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 166],
    ['NF', 2014, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 167],
    ['Megan Thee Stallion', 2017, 'Solo', 1, 'Female', 'Hip-hop', 'US', 'North America', 168],
    ['Roddy Ricch', 2018, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 169],
    ['Pink Floyd', 1967, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 170],
    ['Miguel', 2010, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 171],
    ['Dr. Dre', 1992, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 172],
    ['ABBA', 1972, 'Group', 4, 'Mixed', 'Pop', 'SE', 'Europe', 173],
    ['Martin Garrix', 2013, 'Solo', 1, 'Male', 'Electronic', 'NL', 'Europe', 174],
    ['System Of A Down', 1998, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 175],
    ['Childish Gambino', 2011, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 176],
    ['Major Lazer', 2009, 'Group', 3, 'Male', 'Electronic', 'US', 'North America', 177],
    ['Enrique Iglesias', 1995, 'Solo', 1, 'Male', 'Pop', 'ES', 'Europe', 178],
    ['Lil Nas X', 2018, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 179],
    ['5 Seconds of Summer', 2012, 'Group', 4, 'Male', 'Pop', 'AU', 'Oceania', 180],
    ['TWICE', 2015, 'Group', 9, 'Female', 'Pop', 'KR', 'Asia', 181],
    ['Jack Harlow', 2015, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 182],
    ['The Rolling Stones', 1963, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 183],
    ['Zayn', 2016, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 184],
    ['Ava Max', 2018, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 185],
    ['Macklemore', 2005, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 186],
    ['Frank Sinatra', 1940, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 187],
    ['Michael Bublé', 2003, 'Solo', 1, 'Male', 'Pop', 'CA', 'North America', 188],
    ['Anne-Marie', 2015, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 189],
    ['Logic', 2010, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 190],
    ['Madonna', 1983, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 191],
    ['Alicia Keys', 2001, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 192],
    ['Kesha', 2009, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 193],
    ['Robin Schulz', 2014, 'Solo', 1, 'Male', 'Electronic', 'DE', 'Europe', 194],
    ['Chris Stapleton', 2015, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 195],
    ['Lauv', 2015, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 196],
    ['Paramore', 2005, 'Group', 3, 'Mixed', 'Rock', 'US', 'North America', 197],
    ['Lil Tecca', 2019, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 198],
    ['Lorde', 2013, 'Solo', 1, 'Female', 'Indie', 'NZ', 'Oceania', 199],
    ['Melanie Martinez', 2014, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 200],
    ['Meghan Trainor', 2014, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 201],
    ['Oasis', 1994, 'Group', 5, 'Male', 'Rock', 'UK', 'Europe', 202],
    ['Troye Sivan', 2014, 'Solo', 1, 'Male', 'Pop', 'AU', 'Oceania', 203],
    ['John Legend', 2004, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 204],
    ['Zedd', 2012, 'Solo', 1, 'Male', 'Electronic', 'DE', 'Europe', 205],
    ['Creedence Clearwater Revival', 1968, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 206],
    ['French Montana', 2009, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 207],
    ['Elvis Presley', 1954, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 208],
    ['Jung Kook', 2023, 'Solo', 1, 'Male', 'Pop', 'KR', 'Asia', 209],
    ['T-Pain', 2005, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 210],
    ['Slipknot', 1999, 'Group', 9, 'Male', 'Rock', 'US', 'North America', 211],
    ['Christina Aguilera', 1999, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 212],
    ['DJ Khaled', 2006, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 213],
    ['Steve Lacy', 2017, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 214],
    ['Mitski', 2012, 'Solo', 1, 'Female', 'Indie', 'US', 'North America', 215],
    ['The Notorious B.I.G.', 1994, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 216],
    ['Rammstein', 1995, 'Group', 6, 'Male', 'Rock', 'DE', 'Europe', 217],
    ['Bon Jovi', 1984, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 218],
    ['Skrillex', 2010, 'Solo', 1, 'Male', 'Electronic', 'US', 'North America', 219],
    ['The Killers', 2004, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 220],
    ['Burna Boy', 2012, 'Solo', 1, 'Male', 'R&B', 'NG', 'Africa', 221],
    ['Jhene Aiko', 2011, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 222],
    ['blink-182', 1995, 'Group', 3, 'Male', 'Rock', 'US', 'North America', 223],
    ['Little Mix', 2011, 'Group', 4, 'Female', 'Pop', 'UK', 'Europe', 224],
    ['Summer Walker', 2018, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 225],
    ['David Bowie', 1969, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 226],
    ['Clean Bandit', 2012, 'Group', 3, 'Mixed', 'Electronic', 'UK', 'Europe', 227],
    ['U2', 1980, 'Group', 4, 'Male', 'Rock', 'IE', 'Europe', 228],
    ['Foo Fighters', 1995, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 229],
    ['Labrinth', 2010, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 230],
    ['Gracie Abrams', 2019, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 231],
    ['The 1975', 2013, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 232],
    ['My Chemical Romance', 2002, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 233],
    ['Ludacris', 2000, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 234],
    ['Conan Gray', 2017, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 235],
    ['Kehlani', 2014, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 236],
    ['Benson Boone', 2021, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 237],
    ['Nickelback', 1996, 'Group', 4, 'Male', 'Rock', 'CA', 'North America', 238],
    ['Central Cee', 2019, 'Solo', 1, 'Male', 'Hip-hop', 'UK', 'Europe', 239],
    ['Bring Me The Horizon', 2006, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 240],
    ['Mac DeMarco', 2012, 'Solo', 1, 'Male', 'Indie', 'CA', 'North America', 241],
    ['RAYE', 2014, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 242],
    ['Måneskin', 2017, 'Group', 4, 'Mixed', 'Rock', 'IT', 'Europe', 243],
    ['Led Zeppelin', 1969, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 244],
    ['Luis Fonsi', 1998, 'Solo', 1, 'Male', 'Pop', 'PR', 'Latin America', 245],
    ['Teddy Swims', 2020, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 246],
    ['Tove Lo', 2013, 'Solo', 1, 'Female', 'Pop', 'SE', 'Europe', 247],
    ['The Lumineers', 2012, 'Duo', 2, 'Male', 'Indie', 'US', 'North America', 248],
    ['Olivia Dean', 2018, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 249],
    ['Florence + The Machine', 2009, 'Group', 7, 'Mixed', 'Indie', 'UK', 'Europe', 250],
    ['Billy Joel', 1971, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 251],
    ['Giveon', 2018, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 252],
    ['Deftones', 1995, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 253],
    ['Muse', 1999, 'Group', 3, 'Male', 'Rock', 'UK', 'Europe', 254],
    ['Bastille', 2012, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 255],
    ['TV Girl', 2010, 'Group', 3, 'Male', 'Indie', 'US', 'North America', 256],
    ['Luke Bryan', 2007, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 257],
    ['Dave', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'UK', 'Europe', 258],
    ['Bruce Springsteen', 1973, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 259],
    ['Clairo', 2017, 'Solo', 1, 'Female', 'Indie', 'US', 'North America', 260],
    ['Kings of Leon', 2003, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 261],
    ['Whitney Houston', 1985, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 262],
    ['Jonas Brothers', 2006, 'Group', 3, 'Male', 'Pop', 'US', 'North America', 263],
    ['Amy Winehouse', 2003, 'Solo', 1, 'Female', 'R&B', 'UK', 'Europe', 264],
    ['Avril Lavigne', 2002, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 265],
    ['Chappell Roan', 2020, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 266],
    ['Backstreet Boys', 1995, 'Group', 5, 'Male', 'Pop', 'US', 'North America', 267],
    ['JENNIE', 2018, 'Solo', 1, 'Female', 'Pop', 'KR', 'Asia', 268],
    ['Lost Frequencies', 2014, 'Solo', 1, 'Male', 'Electronic', 'BE', 'Europe', 269],
    ['The Script', 2008, 'Group', 3, 'Male', 'Pop', 'IE', 'Europe', 270],
    ['Glass Animals', 2012, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 271],
    ['Jack Johnson', 2001, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 272],
    ['Jimin', 2023, 'Solo', 1, 'Male', 'Pop', 'KR', 'Asia', 273],
    ['The Offspring', 1989, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 274],
    ['Stevie Wonder', 1962, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 275],
    ['Mark Ronson', 2003, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 276],
    ['Kelly Clarkson', 2002, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 277],
    ['Bee Gees', 1967, 'Group', 3, 'Male', 'Pop', 'UK', 'Europe', 278],
    ['Aerosmith', 1973, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 279],
    ['The Smiths', 1983, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 280],
    ['SEVENTEEN', 2015, 'Group', 13, 'Male', 'Pop', 'KR', 'Asia', 281],
    ['Niall Horan', 2016, 'Solo', 1, 'Male', 'Pop', 'IE', 'Europe', 282],
    ['The Strokes', 2001, 'Group', 5, 'Male', 'Indie', 'US', 'North America', 283],
    ['The Police', 1978, 'Group', 3, 'Male', 'Rock', 'UK', 'Europe', 284],
    ['Vance Joy', 2013, 'Solo', 1, 'Male', 'Indie', 'AU', 'Oceania', 285],
    ['Eagles', 1972, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 286],
    ['Dominic Fike', 2018, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 287],
    ['Dire Straits', 1978, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 288],
    ['Phil Collins', 1981, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 289],
    ['Bon Iver', 2007, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 290],
    ['Avenged Sevenfold', 2001, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 291],
    ['NewJeans', 2022, 'Group', 5, 'Female', 'Pop', 'KR', 'Asia', 292],
    ['Jess Glynne', 2014, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 293],
    ['Rae Sremmurd', 2014, 'Duo', 2, 'Male', 'Hip-hop', 'US', 'North America', 294],
    ['Rex Orange County', 2015, 'Solo', 1, 'Male', 'Indie', 'UK', 'Europe', 295],
    ['beabadoobee', 2017, 'Solo', 1, 'Female', 'Indie', 'UK', 'Europe', 296],
    ['Nelly Furtado', 2000, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 297],
    ['ENHYPEN', 2020, 'Group', 7, 'Male', 'Pop', 'KR', 'Asia', 298],
    ['Nelly', 2000, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 299],
    ['Pearl Jam', 1991, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 300],
    ['Mumford & Sons', 2009, 'Group', 3, 'Male', 'Indie', 'UK', 'Europe', 301],
    ['Disclosure', 2012, 'Duo', 2, 'Male', 'Electronic', 'UK', 'Europe', 302],
    ['LANY', 2014, 'Duo', 2, 'Male', 'Indie', 'US', 'North America', 303],
    ['Celine Dion', 1981, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 304],
    ['Alesso', 2011, 'Solo', 1, 'Male', 'Electronic', 'SE', 'Europe', 305],
    ['Disturbed', 2000, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 306],
    ['Laufey', 2020, 'Solo', 1, 'Female', 'Indie', 'IS', 'Europe', 307],
    ['Bryan Adams', 1980, 'Solo', 1, 'Male', 'Rock', 'CA', 'North America', 308],
    ['The Marías', 2017, 'Group', 4, 'Mixed', 'Indie', 'US', 'North America', 309],
    ['Alex Warren', 2021, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 310],
    ['B.o.B', 2010, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 311],
    ['Tom Odell', 2012, 'Solo', 1, 'Male', 'Indie', 'UK', 'Europe', 312],
    ['Rita Ora', 2012, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 313],
    ['Johnny Cash', 1955, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 314],
    ['Limp Bizkit', 1997, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 315],
    ['Empire of the Sun', 2008, 'Duo', 2, 'Male', 'Electronic', 'AU', 'Oceania', 316],
    ['Phoebe Bridgers', 2017, 'Solo', 1, 'Female', 'Indie', 'US', 'North America', 317],
    ['The Cure', 1979, 'Group', 5, 'Male', 'Indie', 'UK', 'Europe', 318],
    ['Korn', 1994, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 319],
    ['Calum Scott', 2016, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 320],
    ['Jason Mraz', 2002, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 321],
    ['OutKast', 1994, 'Duo', 2, 'Male', 'Hip-hop', 'US', 'North America', 322],
    ['PinkPantheress', 2021, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 323],
    ['NIKI', 2017, 'Solo', 1, 'Female', 'Indie', 'ID', 'Asia', 324],
    ['Alec Benjamin', 2018, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 325],
    ['sombr', 2021, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 326],
    ['MGMT', 2007, 'Duo', 2, 'Male', 'Indie', 'US', 'North America', 327],
    ['Dean Lewis', 2016, 'Solo', 1, 'Male', 'Pop', 'AU', 'Oceania', 328],
    ['LE SSERAFIM', 2022, 'Group', 5, 'Female', 'Pop', 'KR', 'Asia', 329],
    ['Train', 1998, 'Group', 3, 'Male', 'Pop', 'US', 'North America', 330],
    ['Swedish House Mafia', 2010, 'Group', 3, 'Male', 'Electronic', 'SE', 'Europe', 331],
    ['Rema', 2019, 'Solo', 1, 'Male', 'Pop', 'NG', 'Africa', 332],
    ['The Cranberries', 1993, 'Group', 4, 'Mixed', 'Rock', 'IE', 'Europe', 333],
    ['Lord Huron', 2010, 'Group', 4, 'Male', 'Indie', 'US', 'North America', 334],
    ['Gwen Stefani', 2004, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 335],
    ['Journey', 1975, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 336],
    ['Marvin Gaye', 1961, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 337],
    ['George Ezra', 2013, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 338],
    ['Weezer', 1994, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 339],
    ['Lizzo', 2013, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 340],
    ['Fifth Harmony', 2013, 'Group', 5, 'Female', 'Pop', 'US', 'North America', 341],
    ['d4vd', 2022, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 342],
    ['Cage The Elephant', 2008, 'Group', 5, 'Male', 'Indie', 'US', 'North America', 343],
    ['Depeche Mode', 1981, 'Group', 3, 'Male', 'Electronic', 'UK', 'Europe', 344],
    ['Armin van Buuren', 1999, 'Solo', 1, 'Male', 'Electronic', 'NL', 'Europe', 345],
    ['Madison Beer', 2013, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 346],
    ['Bob Dylan', 1962, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 347],
    ['Daryl Hall & John Oates', 1972, 'Duo', 2, 'Male', 'Pop', 'US', 'North America', 348],
    ['Evanescence', 2003, 'Group', 5, 'Mixed', 'Rock', 'US', 'North America', 349],
    ['Jessie J', 2011, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 350],
    ['Earth, Wind & Fire', 1971, 'Group', 7, 'Male', 'R&B', 'US', 'North America', 351],
    ['Toto', 1978, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 352],
    ['aespa', 2020, 'Group', 4, 'Female', 'Pop', 'KR', 'Asia', 353],
    ['Flume', 2012, 'Solo', 1, 'Male', 'Electronic', 'AU', 'Oceania', 354],
    ['V', 2023, 'Solo', 1, 'Male', 'Pop', 'KR', 'Asia', 355],
    ['Shaggy', 1993, 'Solo', 1, 'Male', 'Pop', 'JM', 'North America', 356],
    ['ROSÉ', 2021, 'Solo', 1, 'Female', 'Pop', 'NZ', 'Oceania', 357],
    ['Fred again..', 2019, 'Solo', 1, 'Male', 'Electronic', 'UK', 'Europe', 358],
    ['X Ambassadors', 2013, 'Group', 3, 'Male', 'Rock', 'US', 'North America', 359],
    ['Galantis', 2013, 'Duo', 2, 'Male', 'Electronic', 'SE', 'Europe', 360],
    ['Iron Maiden', 1980, 'Group', 6, 'Male', 'Rock', 'UK', 'Europe', 361],
    ['Foster the People', 2010, 'Group', 3, 'Male', 'Indie', 'US', 'North America', 362],
    ['Tones and I', 2019, 'Solo', 1, 'Female', 'Pop', 'AU', 'Oceania', 363],
    ['Nas', 1994, 'Solo', 1, 'Male', 'Hip-hop', 'US', 'North America', 364],
    ['James Bay', 2013, 'Solo', 1, 'Male', 'Indie', 'UK', 'Europe', 365],
    ['LISA', 2021, 'Solo', 1, 'Female', 'Pop', 'TH', 'Asia', 366],
    ['Goo Goo Dolls', 1987, 'Duo', 2, 'Male', 'Rock', 'US', 'North America', 367],
    ['Lukas Graham', 2012, 'Group', 3, 'Male', 'Pop', 'DK', 'Europe', 368],
    ['Cyndi Lauper', 1983, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 369],
    ['Kacey Musgraves', 2013, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 370],
    ['JVKE', 2020, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 371],
    ['George Michael', 1984, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 372],
    ['girl in red', 2018, 'Solo', 1, 'Female', 'Indie', 'NO', 'Europe', 373],
    ['Carly Rae Jepsen', 2008, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 374],
    ['Papa Roach', 1997, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 375],
    ['Lynyrd Skynyrd', 1973, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 376],
    ['James Blunt', 2004, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 377],
    ['Illenium', 2014, 'Solo', 1, 'Male', 'Electronic', 'US', 'North America', 378],
    ['Passenger', 2012, 'Solo', 1, 'Male', 'Indie', 'UK', 'Europe', 379],
    ["Destiny's Child", 1998, 'Group', 3, 'Female', 'R&B', 'US', 'North America', 380],
    ['Keane', 2004, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 381],
    ['Dolly Parton', 1967, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 382],
    ['The Beach Boys', 1962, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 383],
    ['Ozzy Osbourne', 1980, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 384],
    ['Norah Jones', 2002, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 385],
    ['Tears for Fears', 1982, 'Duo', 2, 'Male', 'Pop', 'UK', 'Europe', 386],
    ['Lauryn Hill', 1998, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 387],
    ['keshi', 2017, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 388],
    ['Stormzy', 2014, 'Solo', 1, 'Male', 'Hip-hop', 'UK', 'Europe', 389],
    ['Tyla', 2019, 'Solo', 1, 'Female', 'R&B', 'ZA', 'Africa', 390],
    ['Mike Posner', 2010, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 391],
    ['Van Halen', 1978, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 392],
    ['Eric Clapton', 1970, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 393],
    ['Ruth B.', 2015, 'Solo', 1, 'Female', 'Pop', 'CA', 'North America', 394],
    ['The Fray', 2005, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 395],
    ['Simon & Garfunkel', 1964, 'Duo', 2, 'Male', 'Rock', 'US', 'North America', 396],
    ['Prince', 1978, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 397],
    ['alt-J', 2012, 'Group', 3, 'Male', 'Indie', 'UK', 'Europe', 398],
    ['Doechii', 2020, 'Solo', 1, 'Female', 'Hip-hop', 'US', 'North America', 399],
    ['3 Doors Down', 2000, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 400],
    ['CeeLo Green', 2002, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 401],
    ['RÜFÜS DU SOL', 2011, 'Group', 3, 'Male', 'Electronic', 'AU', 'Oceania', 402],
    ['Sum 41', 2000, 'Group', 5, 'Male', 'Rock', 'CA', 'North America', 403],
    ['Electric Light Orchestra', 1971, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 404],
    ['a-ha', 1984, 'Group', 3, 'Male', 'Pop', 'NO', 'Europe', 405],
    ['Sufjan Stevens', 2000, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 406],
    ['Beach House', 2006, 'Duo', 2, 'Mixed', 'Indie', 'US', 'North America', 407],
    ['Wham!', 1982, 'Duo', 2, 'Male', 'Pop', 'UK', 'Europe', 408],
    ['The White Stripes', 1999, 'Duo', 2, 'Mixed', 'Rock', 'US', 'North America', 409],
    ['Stephen Sanchez', 2020, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 410],
    ['Djo', 2019, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 411],
    ['M83', 2001, 'Solo', 1, 'Male', 'Electronic', 'FR', 'Europe', 412],
    ['All Time Low', 2005, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 413],
    ['Jimi Hendrix', 1967, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 414],
    ['Aretha Franklin', 1960, 'Solo', 1, 'Female', 'R&B', 'US', 'North America', 415],
    ['Silk Sonic', 2021, 'Duo', 2, 'Male', 'R&B', 'US', 'North America', 416],
    ['Ice Spice', 2022, 'Solo', 1, 'Female', 'Hip-hop', 'US', 'North America', 417],
    ['John Lennon', 1970, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 418],
    ['Kodaline', 2012, 'Group', 4, 'Male', 'Indie', 'IE', 'Europe', 419],
    ['NSYNC', 1997, 'Group', 5, 'Male', 'Pop', 'US', 'North America', 420],
    ['Alex G', 2010, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 421],
    ['Shaboozey', 2018, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 422],
    ['Westlife', 1999, 'Group', 4, 'Male', 'Pop', 'IE', 'Europe', 423],
    ['Creed', 1997, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 424],
    ['Louis Armstrong', 1925, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 425],
    ['Foreigner', 1977, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 426],
    ['Of Monsters and Men', 2011, 'Group', 5, 'Mixed', 'Indie', 'IS', 'Europe', 427],
    ['Taio Cruz', 2008, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 428],
    ['ODESZA', 2012, 'Duo', 2, 'Male', 'Electronic', 'US', 'North America', 429],
    ['Blur', 1991, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 430],
    ['IVE', 2021, 'Group', 6, 'Female', 'Pop', 'KR', 'Asia', 431],
    ['Artemas', 2020, 'Solo', 1, 'Male', 'Indie', 'UK', 'Europe', 432],
    ['Two Door Cinema Club', 2010, 'Group', 3, 'Male', 'Indie', 'IE', 'Europe', 433],
    ['TLC', 1992, 'Group', 3, 'Female', 'R&B', 'US', 'North America', 434],
    ['Thirty Seconds to Mars', 2002, 'Duo', 2, 'Male', 'Rock', 'US', 'North America', 435],
    ['Wallows', 2017, 'Group', 3, 'Male', 'Indie', 'US', 'North America', 436],
    ['Colbie Caillat', 2007, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 437],
    ['Audioslave', 2002, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 438],
    ['Snow Patrol', 1998, 'Group', 5, 'Male', 'Rock', 'UK', 'Europe', 439],
    ['The Jackson 5', 1969, 'Group', 5, 'Male', 'R&B', 'US', 'North America', 440],
    ['ILLIT', 2024, 'Group', 5, 'Female', 'Pop', 'KR', 'Asia', 441],
    ['TOOL', 1992, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 442],
    ['Billy Idol', 1982, 'Solo', 1, 'Male', 'Rock', 'UK', 'Europe', 443],
    ['Pixies', 1987, 'Group', 4, 'Mixed', 'Indie', 'US', 'North America', 444],
    ['Simple Plan', 2002, 'Group', 4, 'Male', 'Rock', 'CA', 'North America', 445],
    ['Rich Brian', 2016, 'Solo', 1, 'Male', 'Hip-hop', 'ID', 'Asia', 446],
    ['MAGIC!', 2013, 'Group', 4, 'Male', 'Pop', 'CA', 'North America', 447],
    ['Gotye', 2006, 'Solo', 1, 'Male', 'Indie', 'AU', 'Oceania', 448],
    ['Powfu', 2019, 'Solo', 1, 'Male', 'Indie', 'CA', 'North America', 449],
    ['Gigi Perez', 2021, 'Solo', 1, 'Female', 'Indie', 'US', 'North America', 450],
    ['Kenny Rogers', 1976, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 451],
    ['Tom Petty', 1976, 'Solo', 1, 'Male', 'Rock', 'US', 'North America', 452],
    ['Jaymes Young', 2013, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 453],
    ['The Who', 1965, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 454],
    ['John Denver', 1969, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 455],
    ['Cuco', 2016, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 456],
    ['Talking Heads', 1977, 'Group', 4, 'Mixed', 'Rock', 'US', 'North America', 457],
    ['Def Leppard', 1980, 'Group', 5, 'Male', 'Rock', 'UK', 'Europe', 458],
    ['Myles Smith', 2020, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 459],
    ['Chicago', 1969, 'Group', 7, 'Male', 'Rock', 'US', 'North America', 460],
    ['Lola Young', 2019, 'Solo', 1, 'Female', 'Pop', 'UK', 'Europe', 461],
    ['Spice Girls', 1996, 'Group', 5, 'Female', 'Pop', 'UK', 'Europe', 462],
    ['Counting Crows', 1993, 'Group', 7, 'Male', 'Rock', 'US', 'North America', 463],
    ['OMI', 2012, 'Solo', 1, 'Male', 'Pop', 'JM', 'North America', 464],
    ['Eurythmics', 1981, 'Duo', 2, 'Mixed', 'Pop', 'UK', 'Europe', 465],
    ['No Doubt', 1992, 'Group', 4, 'Mixed', 'Rock', 'US', 'North America', 466],
    ['The Walters', 2014, 'Group', 5, 'Male', 'Indie', 'US', 'North America', 467],
    ['Soundgarden', 1988, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 468],
    ['Stone Temple Pilots', 1992, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 469],
    ['The All-American Rejects', 2002, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 470],
    ['Bonnie Tyler', 1977, 'Solo', 1, 'Female', 'Rock', 'UK', 'Europe', 471],
    ['Survivor', 1980, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 472],
    ['Matchbox Twenty', 1996, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 473],
    ['The Temptations', 1964, 'Group', 5, 'Male', 'R&B', 'US', 'North America', 474],
    ['The Verve', 1993, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 475],
    ['Omar Apollo', 2018, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 476],
    ['deadmau5', 2005, 'Solo', 1, 'Male', 'Electronic', 'CA', 'North America', 477],
    ['Franz Ferdinand', 2004, 'Group', 4, 'Male', 'Indie', 'UK', 'Europe', 478],
    ['Capital Cities', 2011, 'Duo', 2, 'Male', 'Indie', 'US', 'North America', 479],
    ['Jeff Buckley', 1994, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 480],
    ['Men I Trust', 2014, 'Group', 3, 'Mixed', 'Indie', 'CA', 'North America', 481],
    ['Ben E. King', 1961, 'Solo', 1, 'Male', 'R&B', 'US', 'North America', 482],
    ['The Temper Trap', 2009, 'Group', 4, 'Male', 'Indie', 'AU', 'Oceania', 483],
    ['Hoobastank', 2001, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 484],
    ['The Mamas & The Papas', 1966, 'Group', 4, 'Mixed', 'Pop', 'US', 'North America', 485],
    ['New Order', 1981, 'Group', 4, 'Mixed', 'Electronic', 'UK', 'Europe', 486],
    ['Boston', 1976, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 487],
    ['American Authors', 2013, 'Group', 3, 'Male', 'Indie', 'US', 'North America', 488],
    ['Kansas', 1974, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 489],
    ['Crowded House', 1986, 'Group', 3, 'Male', 'Rock', 'AU', 'Oceania', 490],
    ['Fugees', 1994, 'Group', 3, 'Mixed', 'Hip-hop', 'US', 'North America', 491],
    ['Cascada', 2005, 'Group', 3, 'Mixed', 'Electronic', 'DE', 'Europe', 492],
    ['Good Charlotte', 2000, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 493],
    ['Grouplove', 2011, 'Group', 5, 'Mixed', 'Indie', 'US', 'North America', 494],
    ['Third Eye Blind', 1997, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 495],
    ["Plain White T's", 2000, 'Group', 5, 'Male', 'Rock', 'US', 'North America', 496],
    ['Lifehouse', 2000, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 497],
    ['Motorhead', 1977, 'Group', 3, 'Male', 'Rock', 'UK', 'Europe', 498],
    ['Iron & Wine', 2002, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 499],
    ['Modest Mouse', 1996, 'Group', 4, 'Male', 'Indie', 'US', 'North America', 500],
    ['Take That', 1992, 'Group', 3, 'Male', 'Pop', 'UK', 'Europe', 501],
    ['Europe', 1983, 'Group', 5, 'Male', 'Rock', 'SE', 'Europe', 502],
    ['Big Thief', 2016, 'Group', 4, 'Mixed', 'Indie', 'US', 'North America', 503],
    ['Haddaway', 1993, 'Solo', 1, 'Male', 'Electronic', 'DE', 'Europe', 504],
    ['Rick Astley', 1987, 'Solo', 1, 'Male', 'Pop', 'UK', 'Europe', 505],
    ['Justice', 2007, 'Duo', 2, 'Male', 'Electronic', 'FR', 'Europe', 506],
    ['Frankie Valli', 1967, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 507],
    ['Corinne Bailey Rae', 2006, 'Solo', 1, 'Female', 'R&B', 'UK', 'Europe', 508],
    ['PSY', 2001, 'Solo', 1, 'Male', 'Pop', 'KR', 'Asia', 509],
    ['Travie McCoy', 2010, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 510],
    ['Joy Division', 1979, 'Group', 4, 'Male', 'Rock', 'UK', 'Europe', 511],
    ['Yellowcard', 1997, 'Group', 4, 'Male', 'Rock', 'US', 'North America', 512],
    ['Gloria Gaynor', 1975, 'Solo', 1, 'Female', 'Pop', 'US', 'North America', 513],
    ['Fatboy Slim', 1996, 'Solo', 1, 'Male', 'Electronic', 'UK', 'Europe', 514],
    ['Passion Pit', 2009, 'Solo', 1, 'Male', 'Indie', 'US', 'North America', 515],
    ['Natalie Imbruglia', 1997, 'Solo', 1, 'Female', 'Pop', 'AU', 'Oceania', 516],
    ['Soft Cell', 1981, 'Duo', 2, 'Male', 'Electronic', 'UK', 'Europe', 517],
    ['Jet', 2003, 'Group', 4, 'Male', 'Rock', 'AU', 'Oceania', 518],
    ['The Righteous Brothers', 1963, 'Duo', 2, 'Male', 'R&B', 'US', 'North America', 519],
    ['Eiffel 65', 1999, 'Group', 3, 'Male', 'Electronic', 'IT', 'Europe', 520],
    ['The Human League', 1979, 'Group', 3, 'Mixed', 'Electronic', 'UK', 'Europe', 521],
    ['Darude', 1999, 'Solo', 1, 'Male', 'Electronic', 'FI', 'Europe', 522],
    ['Bobby Darin', 1958, 'Solo', 1, 'Male', 'Pop', 'US', 'North America', 523],
    ['Styx', 1972, 'Group', 6, 'Male', 'Rock', 'US', 'North America', 524],
    ['CHIC', 1977, 'Group', 4, 'Mixed', 'R&B', 'US', 'North America', 525],
    ['Pulp', 1983, 'Group', 4, 'Mixed', 'Rock', 'UK', 'Europe', 526],
    ['Hanson', 1997, 'Group', 3, 'Male', 'Pop', 'US', 'North America', 527],
    ['Edith Piaf', 1936, 'Solo', 1, 'Female', 'Pop', 'FR', 'Europe', 528],
    ['boy pablo', 2017, 'Solo', 1, 'Male', 'Indie', 'NO', 'Europe', 529],
    ['Village People', 1977, 'Group', 6, 'Male', 'Pop', 'US', 'North America', 530]
  ];

  // Verified artist profile photos (Spotify CDN ab676161/legacy + Deezer fallback) — 530/530 coverage
  const SP_PROF_BASE = 'https://i.scdn.co/image/ab67616100005174';
  const SP_IMG_BASE  = 'https://i.scdn.co/image/';
  const DZ_PROF_BASE = 'https://cdn-images.dzcdn.net/images/artist/';
  const DZ_PROF_TAIL = '/250x250-000000-80-0-0.jpg';
  const ARTIST_PHOTOS = {"taylor-swift":"12184bdd29403de54cb9d9c7","bad-bunny":"81f47f44084e0a09b5f0fa13","the-weeknd":"c1719ac9e6a75c1c25835018","drake":"4293385d324db8558179afd9","justin-bieber":"af20f7db5288bce9beede034","ariana-grande":"68412f2d0177a9ebc265ff58","travis-scott":"19c2790744c792d05570bb71","kanye-west":"6e835a500e791bf9c27a422a","ed-sheeran":"d55c95ad400aed87da52daec","eminem":"a00b11c129b27a88fc72f36b","bruno-mars":"c7688aad1bf03986934d7e26","billie-eilish":"4a21b4760d2ecb7b0dcdc8da","kendrick-lamar":"39ba6dcd4355c03de0b50918","bts":"f80ec63ea7a0ef0fba60957d","post-malone":"e17c0aa1714a03d62b5ce4e0","future":"2c472c891062acb4f3068583","rihanna":"cb565a8e684e3be458d329ac","ozuna":"168e2ba445cbe8ceed9afa03","coldplay":"1ba8fc5f5c73e7e9313cc6eb","juice-wrld":"23a60030944f7853c21565ef","david-guetta":"f150017ca69c8793503c2d4f","chris-brown":"6da31b729fc054c7b6958322","lana-del-rey":"b99cacf8acd5378206767261","dua-lipa":"0c68f6c95232e716f0abee8d","nicki-minaj":"07a50f0a9a8f11e5a1102cbd","daddy-yankee":"d6ee4b8b4fa395cb71122bcb","anuel-aa":"a23ceb177745632b517cb7b2","j-balvin":"0405b03342c2e56751b9923d","lil-wayne":"998010cd1075921b5faf16b2","rauw-alejandro":"6d72db3fd29576caa9cb821f","sza":"fd0a9fb6c252a3ba44079acf","xxxtentacion":"f0c20db5ef6c6fbe5135d2e4","karol-g":"3869e286c9043f85e8e4bc06","21-savage":"4f8f76117470957c0e81e5b2","lady-gaga":"aadc18cac8d48124357c38e6","arijit-singh":"adfb0b2df04b77e43b5f7375","imagine-dragons":"ab47d8dae2b24f5afe7f9d38","maroon-5":"f8349dfb619a7f842242de77","beyonce":"7eaa373538359164b843f7c0","lil-baby":"345f9be864ad543c7597936e","khalid":"8f77c3eddc1869e9542b04bc","feid":"408c139196e09d0602518769","calvin-harris":"8ebba5e60113b48de8c11f6b","linkin-park":"527d95dabbe8b8b527e8136f","myke-towers":"5e1c48a8d1b9ce8346539acb","shakira":"17f15f351cba70561ad8bcac","peso-pluma":"e5283f5b671cf618b82a2696","lil-uzi-vert":"0eb7019b6bb9ce078a9ac03b","maluma":"1b0d196ca84f4a0d076b4570","sia":"f0a7800234b76ed35bd26596","olivia-rodrigo":"b14eb4dcfd2f3858bed06e44","morgan-wallen":"98a9ee5f9cac5e3efa057f30","young-thug":"9f2fb33940aac624dc5d100d","doja-cat":"8a0644455ebfa7d3976f5101","j-cole":"c401ea77e86ee984b1ba9fc2","harry-styles":"e309f8c3056a59f20d0968ca","pritam":"cb6926f44f620555ba444fca","farruko":"169beb8b0caaaf0b365c88fe","queen":"73e4d22612ac8d944b5789b4","fuerza-regida":"ce436c411ab2436c7ab2c04d","shawn-mendes":"58b4b9419486550f6fda0535","metro-boomin":"28f1e72b31e756ea3f3a51e7","one-direction":"s:6c89c662ad0ab75bc2af9a3ae2b16f811daced50","sam-smith":"0e64fb94acbb752960c823e9","arctic-monkeys":"7da39dea0a72f581535fb11f","katy-perry":"b2fc60388e7581b878a2a4a8","adele":"68f6e5892075d7f22615bd17","michael-jackson":"997cc9a4aec335d46c9481fd","tyler-the-creator":"df2728294ff77dd11eeb18fb","selena-gomez":"815e520e3ce7fe210046ba66","pitbull":"700606d9484bcfff3fba700d","the-beatles":"357fdaf56c64a36a36741538","gunna":"d:f6ae30d19f7e865c79b070de2087bd96","sabrina-carpenter":"78e45cfa4697ce3c437cb455","playboi-carti":"ba50ca67ffc3097f6ea1710a","wiz-khalifa":"c66b0a8c3268f0b6556f64a8","halsey":"15136101a0f63f0b2800b9dc","frank-ocean":"ee3123e593174208f9754fab","a-ap-rocky":"ad160b333f9a240f84aff7d7","miley-cyrus":"e6431a229c528350779bf77e","the-chainsmokers":"4567279fac84a0375c3d819b","jay-z":"73de139b5475bf01f2bff759","twenty-one-pilots":"61a7ea26d33ded218cd1e59d","cardi-b":"a23286f24edd4a7dbdc6311d","marshmello":"d2b42f0e08238b0acca3381f","camila-cabello":"76470faf6330235edbcb90a9","red-hot-chili-peppers":"c33cc15260b767ddec982ce8","uicideboy":"c1ad1db1d1dfc9c9a346426b","onerepublic":"3202f1bcacc6d8f581f32ffd","don-toliver":"95ef459a84c75fbdc20a070c","50-cent":"s:a30a099060941eca3d49be5b4305fccc98d14856","snoop-dogg":"c19a88576ebe6fcbb325c297","avicii":"ae07171f989fb39736674113","diplo":"72bcf66fe4545163fb217b91","mac-miller":"ed3b89aa602145fde71a163a","zach-bryan":"6492861f8e00ecfb8cabea3f","the-neighbourhood":"df0b5ac84376a0a4b2166816","tate-mcrae":"eefdef74a162b2913094ad9c","luke-combs":"147f54ed9d9d5f98efdfddd2","dababy":"3552638b88297e6ec45a3934","metallica":"69ca98dd3083f1082d740e44","akon":"3adb5ae14cf81ab05cf3a9e5","elton-john":"0dc33a1c53bb58a84b45d6a7","kygo":"e5ea1aa1404629c12ad86658","kali-uchis":"37cfef7964da2f1b983b0279","trippie-redd":"bb2dd30a6c15bdeeb131e525","usher":"b13684907cd609d10d41f0b8","sean-paul":"60c3e9abe7327c0097738f22","justin-timberlake":"7a5cfe2597665a3d160e805e","charlie-puth":"6721f541fb123145d4cb3ace","jason-derulo":"fb65e1af01cf95c25bd29ed1","lil-peep":"3d9d59e200e82fa53d8781a1","blackpink":"623538b7014238c54ceee056","daft-punk":"d3aa7cc0e419b6c459b08e8e","bebe-rexha":"7399dec4b32158eadba0f667","tiesto":"f4973f7346a2f35e56b63d57","demi-lovato":"42d7061876b87861d7c8f3fb","radiohead":"959527d2fabc9c64287e57b9","ac-dc":"c4c77549095c86acb4e77b37","fleetwood-mac":"c8752dd511cda8c31e9daee8","kodak-black":"cbca429e353792c21e52edae","a-boogie-wit-da-hoodie":"4d59ead49c9a6432036b3cc6","ellie-goulding":"5c461001b3489a0a523f63ee","daniel-caesar":"e4d94f7cbebb17504c25d419","shreya-ghoshal":"e7ce89a9f5d11e0ba26677eb","black-eyed-peas":"f2200ce505d25e1d7e1561be","alan-walker":"e205a6b55ad34e18375e96da","hozier":"ad85a585103dfc2f3439119a","britney-spears":"a82576e3d9f02b310e15a262","flo-rida":"655ca8f3196953554b479452","ar-rahman":"b19af0ea736c6228d6eb539c","p-nk":"7bbad89a61061304ec842588","nirvana":"s:e797ad36d56c3fc8fa06c6fe91263a15bf8391b8","tory-lanez":"0bb76de09defd5d14e735176","big-sean":"3d5b14b45d4c3d10d23b03ff","james-arthur":"386be16b877c346bde3c5dbb","dj-snake":"175df1a8848d8ff67c6d5600","pharrell-williams":"f0789cd783c20985ec3deb4e","green-day":"6ff0cd5ef2ecf733804984bb","swae-lee":"bccdbb98ab5d54454cd0fe85","the-kid-laroi":"1cea74b0fa7d098d5e80cd87","bizarrap":"a3257e23170a732bf11d3a0b","stray-kids":"91be1e574fd2e0992f94decb","pop-smoke":"597f9edd2cd1a892d4412b09","tame-impala":"e412a782245eb20d9626c601","migos":"f4593f7b778219838d858c34","ne-yo":"ca118e3822061f7b7f6bc537","polo-g":"bedf3bdf589da06d1567196c","partynextdoor":"957320981e31e862bc2fb844","kid-cudi":"5f00bb6dd7a7008d14156630","charli-xcx":"6fa76436a2bba83b9f1d6fd1","zara-larsson":"cbfb8295e334da7f2c8b4bff","joji":"b6d7836808e8b99fc8c7aadc","noah-kahan":"5b141d30d14fb78458dac5ce","rosalia":"9354faf80eb87961466edfbf","gorillaz":"dd5b57b40cf2aaeccd07835e","panic-at-the-disco":"b256ae9a4b82bfff97776ae2","fall-out-boy":"1854c707ee739f6bba1111ee","2pac":"7f5cc432c9c109248ebec1ac","bryson-tiller":"b0ff28b9d4bed74c66901b2b","lewis-capaldi":"dc9e707b0d0e591e08d3f549","cigarettes-after-sex":"2e08fd554de35c3ef1db7fd9","bob-marley":"s:357fe6ef3655b1b33855e33546e3c174a38a1a36","brent-faiyaz":"582fbf712f5b6a9bf65d9b84","guns-n-roses":"50defaf9fc059a1efc541f4c","mariah-carey":"17037ab32f28bf1e7b092bde","nf":"8fcc5c49d2116d7251ecbd65","roddy-ricch":"88d7900663b237167c4be332","miguel":"35e36c368fdcd26aba296bd1","pink-floyd":"c424aa2c2ffe2c2a1b1f4837","dr-dre":"s:ab67726900008f74250b3af4b06e1fcf538d398b","megan-thee-stallion":"87bd67666fc718a750ea804f","abba":"144d2bd5d672fcb0f38be00b","martin-garrix":"f5b8ee60f1f4ee3453aba40b","system-of-a-down":"60063d3451ade8f9fab397c2","major-lazer":"ab312009266614f4d3185229","childish-gambino":"c3dc5429b676b16d451e5f77","lil-nas-x":"1fef0cc0f10539ed9b35d50d","5-seconds-of-summer":"87cde49a53cfbdbecf68fe02","enrique-iglesias":"4fa1405802a42c665b0f2dd1","twice":"3d8820046fd455b38d644864","jack-harlow":"a429476ce354e2f9047ee841","the-rolling-stones":"2b72b000ac948eba03bb3afe","ava-max":"eeb78278ee29fb6bfb9010f7","zayn":"830845d2fa6c5c7874176951","macklemore":"488b3b242f97163a7f8e17b9","frank-sinatra":"248223ed1a612f85b14da149","michael-buble":"4fc97b9fa6874f06699c535e","madonna":"ed2208b41d49ebd24687985b","logic":"4309e7be1610df9a1fd34793","anne-marie":"f94a7e185158d0950f07310b","alicia-keys":"ac35ca95fd6b0d7de6225667","lauv":"9dde640a32d379dd5869fe4e","kesha":"1c43cbfb50d7ac393df96ae5","chris-stapleton":"a0c87c8f329b436eac8b9784","paramore":"b10c34546a4ca2d7faeb8865","lil-tecca":"5433d9d8519ad0635d8bd869","lorde":"69f12b4d25517a2a8e9ba6e5","melanie-martinez":"049b4a6c038ea063a413c5df","robin-schulz":"869ddcc058c5ff2a459ad8d5","oasis":"23a08396d484aa0e81d73527","troye-sivan":"867f3b6ab5f4253a6e947490","meghan-trainor":"240d44db603d49305d3d7b56","john-legend":"d371485d6a9c4c46bb9b66a5","zedd":"eefa05f0b8fcafd4beb19d31","creedence-clearwater-revival":"d2e2b04b7ba5d60b72f54506","elvis-presley":"9a93e273380982dff84c0d7c","french-montana":"f0b97b063e689942ee6a2fd3","t-pain":"23981d9ba3b853b4534b80a9","christina-aguilera":"4a69ef1c3d566709985ce452","dj-khaled":"d445349a29400dd5f5180c0f","steve-lacy":"d:1ddf70d9445da4439a16bfea909d77f6","jung-kook":"d:7e8a65d06b7c0293ff33f44e34a8b7e6","slipknot":"f5bd8b1496eb4fb7ca5031ad","mitski":"af731fe1a006c29152075c89","the-notorious-big":"s:fc074d287739cca12a89c76fd338ff7d4aa4acee","rammstein":"32845b1556f9dbdfe8ee6575","bon-jovi":"52aade0d2ea19706074da4b9","the-killers":"207b21f3ed0ee96adce3166a","burna-boy":"b4e44d0f4e3e47af2cf06f3f","skrillex":"09a2575e4cfa8af8bce207d1","summer-walker":"7dccb6280ed3402110d43ce3","jhene-aiko":"a549c55ea928defc166d971e","little-mix":"08cd53940cbf5813ee5fe565","clean-bandit":"f995542c4f68f8ae4f05b5f6","david-bowie":"b78f77c5583ae99472dd4a49","blink-182":"5da36f8b98dd965336a1507a","u2":"ba9faec141011cab24faccf5","labrinth":"18d3c3e8a880f73e0f5688ab","the-1975":"0c6e752cbb1e6d1416970f5a","gracie-abrams":"e1800836d95b63c49e60ea3b","foo-fighters":"1db35bc9c01d2b1c151e44ce","conan-gray":"4c2b62d4748524454a6f99b0","my-chemical-romance":"0c55e74e435910793888f7cf","ludacris":"af84ce67e0eeab648a21801d","nickelback":"2b4ea46f1ccb49ec25e74273","kehlani":"cf865d7d399a41e1bd036149","benson-boone":"fe3bab531cafaf7189d7b1a4","central-cee":"6ce131983245fc2e6940f6c2","bring-me-the-horizon":"ca0355e5fc475d2520f0d967","mac-demarco":"c9aca5b6d4c528caf75e8a1d","maneskin":"46d0db8a86fda630ec12401f","led-zeppelin":"s:16eb3cdae0d824b520ac17710e943a99d3ef6602","raye":"d9b6eb671700503c0e6205a9","teddy-swims":"36eb08698aa7794372c97b97","tove-lo":"052316e437e3525c9f9b473b","luis-fonsi":"c6d0b61964db6f0e5ab0550f","the-lumineers":"0f882273183345499155d6ed","olivia-dean":"5c7577ad44daeb7ce4b941a1","deftones":"e3ac5eb948e78d9285d1dbdb","giveon":"e357870455bc56f7ef4147f8","florence-the-machine":"836eb0a7a82eb8f4133ee04d","billy-joel":"b34057d59275011032ef8bc8","tv-girl":"d80695211689a9c8c3fee3b0","muse":"d:cd7c5861be0009d3b75d4d3c069317a7","luke-bryan":"09d00e2d4bc8555c68388b95","bastille":"f357b48e4344812b4e3c336f","clairo":"4804c4a44c85afea1a72d1bd","bruce-springsteen":"81df2fa2f937029ec986bbb8","dave":"2f23c7e361cef62490f44057","jonas-brothers":"de2323227a226d122c8e8350","amy-winehouse":"2ceb023b10da17590878e88c","whitney-houston":"cd9f60ab57585bf3b77ecc51","backstreet-boys":"7b3634864a78ab6bd1d77c36","avril-lavigne":"cea575e8c9519d4367984256","chappell-roan":"d258ecb0d66244e6300bcf64","jennie":"3feb82fe1bb947a2aa65f6b8","glass-animals":"eb2cc96b0ed023c5e3675b6f","the-script":"39cf57b090fcaefe756c91c3","lost-frequencies":"983c9d4a7428701043498acd","jimin":"cf3a9c35db52ba44f3b921e3","kings-of-leon":"4e0be890b66350e999ffb4a1","jack-johnson":"9d51a41ee2f307c8fb60c93b","stevie-wonder":"s:05489744160e3f6f94f707fa1e2a6d4bbd14a298","the-offspring":"ffb1ffb7c417745cdad67b88","mark-ronson":"105cc9628c315b29d299fbb4","kelly-clarkson":"746edb2e3374237bc2f29ea1","aerosmith":"c5733401b4689b2064458e7d","bee-gees":"s:c707552215757c7f2dc6071e32d487a3c7b28d3f","niall-horan":"536b839c5962c26b847d1013","seventeen":"d:6e358a63b8d449f701a742d45adef635","the-smiths":"d:458e4ee61a7fc57a79ac2b9b20c47bd9","the-strokes":"d:88e8ecd06aae5cd69d414af57a67f339","the-police":"d:5b4796f1d81da41fa45db0eda8d51b04","dominic-fike":"d:e0b1589f2025116e79a400b37790edd5","eagles":"d:178be204025c8d38a72113564b647baf","vance-joy":"d:7193e13dea1bf3dfd91bf84005bebacf","dire-straits":"d:400d3ece017a3482e9aae5d0c0a951f6","phil-collins":"d:206b79a942ee278de023a9d3cd732f87","avenged-sevenfold":"d:6577dccc570c0c95fbcf09c7bf66cbbe","bon-iver":"d:6edd41ee3cd3005077e07647242fb238","newjeans":"d:0866c2c1d7d00879f5db46ddc1250db8","rex-orange-county":"d:d640af51d068ce141a291ddb86ade27b","jess-glynne":"d:ceec8684241b9e7ea0db352a2b5ae5d0","rae-sremmurd":"d:3c49e7b66a17d5f37a739d732151c77f","beabadoobee":"d:9a677342b08c4ce2ed2d75e8ebfd5b85","enhypen":"d:03e5c2e41dc6dd55fcde47bd6b217349","nelly-furtado":"d:47b4d4c66c9fd9d6c49f08e2d5699aaf","pearl-jam":"d:3e279f4e0269fdb2733474ddfa074a91","nelly":"d:dc43f109ef8abdcfe23c1894ac1d54ce","mumford-sons":"d:cc9cd639e4f4b34b441aac4433e20a0b","disclosure":"0b084ede947f009beade9a6a","celine-dion":"fe81f2540f9fa7564dd5e05c","lany":"d:c29ff56d78f7a5246c7fbd5221e46723","laufey":"c751deb23ed62e7cadfb669a","disturbed":"6823b6df396ecf49931e34a1","the-marias":"af586afa2b397f1288683a76","alex-warren":"0548e7c357122cda80128c8f","bob":"834607348a8574d8f3b7a2ca","tom-odell":"89633578648b0b51f53d167f","rita-ora":"2403c5e6acee38b042033062","limp-bizkit":"s:67ab66b1154c3115005086d60853fc954717a2ea","johnny-cash":"94a8326675bfcafb20f0a235","bryan-adams":"9333e218db341b192817db03","empire-of-the-sun":"c806f3e714afa21861e20248","the-cure":"dd427c765c409ec02dc3a868","korn":"29af2ffb6f4ddd6324f878bc","calum-scott":"bcf0a0b7d6dabc8f6376f045","jason-mraz":"ead36c5fd05aae7d7f3463c6","outkast":"0cb3f95b9f8f7337e135a925","phoebe-bridgers":"6e2d4ab2b84463aa4c349311","niki":"0654e511623cba4e0e9e2f0c","alec-benjamin":"95aaffe5878e7483f27636d0","sombr":"d:82ef9a2db0c80f8588569d955c78d695","mgmt":"9dccdc8f4087cbe2bdedc9d3","le-sserafim":"b976b6defd4f7343c78d63c0","dean-lewis":"7410debc2c0d4ae58f668874","train":"fe613747ea3666f4c75b9884","swedish-house-mafia":"9614fcf985ad6fc5b4a7c3de","rema":"d3c02a2a399fade619a9ae5c","lord-huron":"0d4d3bb72e9375017fd94f71","gwen-stefani":"cb243eb64e92b61504ea957b","journey":"e848dfb35ea4969099662dfd","the-cranberries":"9d7ed10720669900a0649c98","george-ezra":"be936a26ceb9cbbdec7df15b","marvin-gaye":"s:aa28a931be2da1c33411b0d6c106bcf6e3d17de7","weezer":"ed4caac362c0498e92337a5c","lizzo":"5f899fad97d04c35bfb8d561","fifth-harmony":"5acb3cb0a8b87d3952738b97","alesso":"d:00153f7b9e83fd1ef39cf1a94776aae3","cage-the-elephant":"a97920d922f6354862f331d4","d4vd":"7dad3e7c38bc881e6d2ae432","madison-beer":"e49a051508f6c1eeaecff664","bob-dylan":"791742524609864273747ef5","daryl-hall-john-oates":"ae81417d966e209b735b1160","evanescence":"f42c2c9bead41b262780ea89","jessie-j":"92b8a2548ec8c91bb5ef418e","pinkpantheress":"6bf10d74063b45938f5d8656","earth-wind-fire":"9722e16a886767adf1178f92","toto":"a59a5bcab211f964fe9bfb06","aespa":"91e32e2cd7196e8cdb14c232","flume":"d6ec6e1162ee709ad829cf82","shaggy":"2c67fdc2e3dfc796fc689c5c","rose":"3939f5ec8323cf370fc9e99e","fred-again":"68935b1f2ab5f3c2cb8c181a","v":"89a07818e5d02039a6ef3181","x-ambassadors":"35f2a8dddaab012cd904c8fa","galantis":"ee55f043ab47eba644af4d22","foster-the-people":"22b8e662f0cfdddac8ab22bb","iron-maiden":"f04a01764d3c387adb8429f1","nas":"153198caeef9e3bda92f9285","tones-and-i":"723ebba8eaa7dc4f8c5ac9bb","james-bay":"58d57084e75247d33ce25eaf","lisa":"3c88464ba063f0ae5d326738","goo-goo-dolls":"e7b66b8c4ba729848574df7a","lukas-graham":"a74cfdcc8251c711227bb0e5","cyndi-lauper":"2ce81feb2e664545c54dd40d","jvke":"9028079005146db88f6133d0","kacey-musgraves":"81a4837fda8c9e356bfb6252","george-michael":"a45d8843ba426dcecab75f7e","girl-in-red":"1b15c2ad299fdcf864a09742","carly-rae-jepsen":"55e3a8d4fe7f0053fffca258","papa-roach":"d3757f63ec317d0309a8115a","lynyrd-skynyrd":"3f02c2ff7ea1aa208e015f57","illenium":"670c3c362b6b4e622e04fdc4","armin-van-buuren":"d:d0e284af11bc5053a1bdfa20d08f764e","depeche-mode":"d:b18856da7850c8b8cb10476fefc15657","passenger":"1db35eda4767f388204fc4f1","keane":"41ad42c0fd1dabe8db013a7a","james-blunt":"4dfd11efebaa42fb094be0cb","ozzy-osbourne":"be40717ab20a580f15ad3967","the-beach-boys":"03403f173bbd82bf5fa559e5","norah-jones":"ed83d3ea063d87ce7e708f00","tears-for-fears":"1e63dea1bded4ae1d53b5c9a","destinys-child":"f75e64532704bd6acf0b4e76","stormzy":"29d341587008be15722a6729","lauryn-hill":"d:adb1eedb975c545a2e3755d445deb07e","mike-posner":"7adb9b4f4a089a65b069e6b9","tyla":"69719e4164b893213a525d25","van-halen":"d8475001d2700686e1008dfb","eric-clapton":"0d67fdffbcf3e8a75ae74a70","ruth-b":"4645418b3c83cadd0fbb6868","the-fray":"7c5c119057cbc6834442e637","simon-garfunkel":"s:b32f349333d0710b002b0439fc504558e46bcb07","prince":"adf109a73dae96653131b023","alt-j":"19e2a05c2526744696863b08","doechii":"ca2fee52c41d3f58ceb6474b","3-doors-down":"2064b57344edc592454c8090","rufus-du-sol":"7f329bea3e482d9a6dec3895","ceelo-green":"8079989370c50963b60ee7bc","sum-41":"625af80b68ae4eb559c6c417","a-ha":"294570977675d1359d07ce2c","electric-light-orchestra":"6ee22df4403027ae525ced87","beach-house":"b3e38a46a56a423d8f741c09","sufjan-stevens":"aa3493a5a9e82d1e04d1b61a","wham":"2ebf587c72f9e5159da9ce55","stephen-sanchez":"f72f412524899c92e4757429","the-white-stripes":"70cc06de8fc28226d4743cd9","m83":"961ef259d6d8101edd2f80c0","dolly-parton":"d:e0e4946c2e4149aa1421ec181e1e1fc6","all-time-low":"8625dac822c90c5f8c605170","aretha-franklin":"f12270128127ba170f90097d","silk-sonic":"s:ab67726900008f743f22dcab715891ad4e39da71","djo":"4113d395582d3667b7978430","john-lennon":"e336079626f2a1be7456486c","kodaline":"b56a61c1c5b7a361300ac2ca","nsync":"9414ef07d0ca697726912df1","alex-g":"cfa32469a372188d27bd17b7","shaboozey":"eb786bf6ceec60d49c2f39f0","westlife":"7299fecc45211132432d7d8c","creed":"0d86c8971cc4d6fa63d58bae","keshi":"d:9173aeca68d2cd14d0e1283e54f198df","foreigner":"8260060276f5df1577d3c55c","of-monsters-and-men":"e4dd88af4c7ea59464728229","taio-cruz":"153171480a6f22912253b9f1","odesza":"9f4a0cbfcc9b274344681ccb","blur":"00620d736644d2359ce99430","ive":"449a2f7de5ed6d211cf0eee8","artemas":"bbfb6b5fce2ba645cb8b2c9e","two-door-cinema-club":"86faeb97a905a571b2c361a0","tlc":"26f367a12bb6de3ca17d6c1d","thirty-seconds-to-mars":"5307a8a358283efe769d9c2a","wallows":"fde4e7d59f6d8868e2ffdaf5","colbie-caillat":"9763e9261ff1ad574a235068","audioslave":"5a865295befda9e060a72cb0","snow-patrol":"9b328846dc38b0a620da1ce2","the-jackson-5":"b1c1521f729404e6593fdac5","illit":"5191923deb0a17fa49bf075b","tool":"13f5472b709101616c87cba3","billy-idol":"69408d3a9d82c2307dd8699d","pixies":"419ffe5eb82b7460c76a986a","simple-plan":"f8a6c76b696c37d752a6797e","rich-brian":"c13929d20a265e45fadadbc9","magic":"43a7fd3594d354aef0d6340c","gotye":"45c53413a4f0198251481b0e","powfu":"13fc848e2ad791d2d0d2b426","gigi-perez":"d58f13475be93b37bb63893f","kenny-rogers":"43eec847b2e3aaa5f4edbd23","tom-petty":"4b7d3bc260ab7680b072e2e5","jaymes-young":"87528aedec4b8d5586768014","louis-armstrong":"s:ab67726900008f7453b6519baafe8f4d6135453e","john-denver":"748322a35cb459c837d5ac9e","the-who":"s:ab67726900008f74456d5397bdf11547ef38ca93","talking-heads":"bb4de17ec7fc20b1c489e4ff","def-leppard":"732222a7a4c725918f485a42","myles-smith":"d:88bb713efdddb7df221fc5b82107c290","ice-spice":"ab47bb63dae13065213602cd","lola-young":"b9fb07d9832af024020defac","chicago":"bab088e2157b02848dfcbc1e","spice-girls":"73c2a37d1989a4c647d5d0d0","omi":"d:a5bcab4240fc8396c44b7e0eee795548","counting-crows":"e49e02d94a91ccdb846a62fa","eurythmics":"145a01fb993c3088fe6ac5e7","no-doubt":"s:ab67726900008f742bc169ddd09632b994baf3b1","the-walters":"d:fbbab7483eaec12f5ae9147dcddc1b86","cuco":"35869fcd31b5d3252d636595","soundgarden":"afa254b2a224584485286526","bonnie-tyler":"4ca4431cf4b1227eba8288d8","survivor":"s:b138642e8356c9b946e82cfc79d0b047fa886a02","the-all-american-rejects":"8a05b6b10635b63ebc45ae54","matchbox-twenty":"07481cf6a8a9a7f6dcae30a8","the-temptations":"ec212a39ffa4182a0fff4e3c","stone-temple-pilots":"4bb64f87db255d76538b905f","the-verve":"s:ab67726900008f742fb11ff7658def8d8a52957c","deadmau5":"89ffabe57a25cedeca3309e7","capital-cities":"bd88e9240bca1b3dd261b6e3","franz-ferdinand":"69ecfa7557856564c968640d","men-i-trust":"fd30ebd7e80dad6b2383aab0","jeff-buckley":"s:2a93d455e8981b0e1f6f1918b934c454c1243b20","the-temper-trap":"6a87f14ae59aa170f7e75c67","hoobastank":"5be693bf4cb6f511fa92802a","the-mamas-the-papas":"4626b4e3185058d73c9ec7a7","new-order":"a080a8e96758f416301578f9","ben-e-king":"s:4aeefd0795c5b9e1f73f78057467702e720dc1a7","american-authors":"be05f8ff387fda83f257ed53","kansas":"4a5ee495f61402a3959b2d9c","crowded-house":"44cb4815148bd49c0a600b89","boston":"s:139ceddacee8f07f3f1be630ce73a1e9f75fbe5b","cascada":"37a3c70aad6ff85f8409924e","good-charlotte":"c4d383def970a8566db1cd2a","grouplove":"212e97916d72380d77a9db17","third-eye-blind":"6b1e8135b0741308a3f38ded","plain-white-ts":"e7307e9f17a33d20de1688ae","lifehouse":"621cdc23c3db9d37d780762e","motorhead":"ac770510ba9bb6dc9c4905c0","iron-wine":"d658bc80540e6d8944109166","modest-mouse":"bbeb3fbba1fa605214d010cd","take-that":"66d90fed35e11f411ff65e6d","europe":"51ba2c239e9b90d417f1d23e","big-thief":"b2be573b9d9ca2bf7f113d92","haddaway":"d:dc5b61aa62fe270b61dcb77b2038a30f","rick-astley":"854861dff9a24a1ed3dfdc7d","justice":"31f6a05c867dce1ef426c2e0","frankie-valli":"s:ab67726900008f74b8af37ba12c1ad7ebcc63c25","corinne-bailey-rae":"b1b9aad27babaa7833c4362f","psy":"d:fff83cade2015634a283e3c955871162","travie-mccoy":"af115cb8c3abf7629111fabc","fugees":"s:e67c9e63857baf63fc06d8b06ac286d98ef20af1","yellowcard":"924f9b28b4414f9635fdb200","gloria-gaynor":"b75ca1c0223fc450dfe3c1ec","fatboy-slim":"c20ed3229eeced918966a009","passion-pit":"6273d3707ef2fc8a53922068","natalie-imbruglia":"38ea1b9fe735fd81ca6fd27b","jimi-hendrix":"d:2deec542fc75d5691434c407ee077ff7","jet":"7fee6883cc7e990e5b6de167","joy-division":"s:ab67726900008f74f7eae10ab5f7eb60de1c715b","eiffel-65":"2a1cd4d3c6f9f6cbf32ad878","the-human-league":"2aeee2aea5a1a1e3b76b0501","darude":"2fe2de0779658eeb9665ccb4","soft-cell":"s:ab67726900008f740564b6c825349fc15885bd76","styx":"c2a482e06d5e31e6cc6cf7ec","bobby-darin":"s:ab67726900008f7492f83e9f6b9f4b89c56c5811","chic":"4c74c17081e7e0ef8b5eb323","pulp":"2a7e3dfda16364548dfdc915","hanson":"100792a5617d1432ae4864f1","boy-pablo":"aaaf85682f1fecc9bdd675fe","edith-piaf":"4ffde9b9fb5abeb2e14cef0d","village-people":"60571cd7326957308bad6380","omar-apollo":"ae8080a07532b843b42acec1","the-righteous-brothers":"s:b101249b1356e58639c151a4772258caea50197d"};
  function getArtistPhoto(nameOrId) {
    const key = slugify(nameOrId);
    if (!key) return '';
    const v = ARTIST_PHOTOS[key];
    if (!v) return '';
    if (v.startsWith('s:')) return SP_IMG_BASE + v.slice(2);
    if (v.startsWith('d:')) return DZ_PROF_BASE + v.slice(2) + DZ_PROF_TAIL;
    return SP_PROF_BASE + v;
  }

  function buildRoster(songs = [], streamsData = null) {
    const streamsMap = new Map();
    const items = (streamsData && streamsData.items) || [];
    for (const pair of items) {
      if (Array.isArray(pair) && pair[0]) streamsMap.set(Number(pair[0]), Number(pair[1]));
    }

    const byNormArtist = new Map();
    for (const s of (songs || [])) {
      if (!s) continue;
      const title = s.title || s[0];
      const artist = s.artist || s[1];
      const tier = s.tier || s[2] || 3;
      const year = s.year || s[5] || 0;
      const art = s.art || s[6] || '';
      const trackId = Number(s.trackId || s[7] || 0);
      if (!title || !artist || !art || !trackId) continue;
      const key = norm(artist);
      if (!byNormArtist.has(key)) byNormArtist.set(key, []);
      byNormArtist.get(key).push({
        title,
        artist,
        tier,
        year,
        art,
        trackId,
        streams: streamsMap.get(trackId) || 0,
        slug: s.slug || slugify(title + ' ' + artist)
      });
    }

    const out = [];
    for (const r of RAW_ROSTER) {
      const name = r[0];
      const key = norm(name);
      let tracks = byNormArtist.get(key) || [];
      if (!tracks.length) {
        for (const [k, list] of byNormArtist.entries()) {
          if (k.includes(key) || key.includes(k)) {
            tracks = list;
            break;
          }
        }
      }
      if (!tracks.length) continue;
      tracks.sort((a, b) => (b.streams - a.streams) || (a.tier - b.tier));
      const topSong = tracks[0];
      const hintSong = tracks[1] || tracks[0];
      out.push({
        id: slugify(name),
        name,
        debut: r[1],
        type: r[2],
        members: r[3],
        gender: r[4],
        genre: r[5],
        countryCode: r[6],
        country: COUNTRY_NAMES[r[6]] || r[6],
        continent: r[7],
        rank: r[8],
        art: getArtistPhoto(name) || topSong.art,
        topSong,
        hintSong,
        hay: key
      });
    }
    return out;
  }

  function compare(guess, target) {
    if (!guess || !target) return [];
    const yrDiff = Math.abs(guess.debut - target.debut);
    const yrArrow = guess.debut === target.debut ? '' : (target.debut > guess.debut ? ' ▲' : ' ▼');
    const debutTile = {
      key: 'debut',
      label: 'Debut',
      value: guess.debut + yrArrow,
      status: yrDiff === 0 ? 'exact' : (yrDiff <= 5 ? 'close' : 'miss')
    };

    const typeLabel = guess.type === 'Solo' ? 'Solo' : `${guess.type} (${guess.members})`;
    const sameCategory = (guess.members === 1 && target.members === 1) || (guess.members > 1 && target.members > 1);
    const membersTile = {
      key: 'members',
      label: 'Type',
      value: typeLabel,
      status: (guess.type === target.type && guess.members === target.members)
        ? 'exact'
        : (sameCategory ? 'close' : 'miss')
    };

    const genderTile = {
      key: 'gender',
      label: 'Gender',
      value: guess.gender,
      status: guess.gender === target.gender ? 'exact' : 'miss'
    };

    const genreTile = {
      key: 'genre',
      label: 'Genre',
      value: guess.genre,
      status: guess.genre === target.genre ? 'exact' : 'miss'
    };

    const countryTile = {
      key: 'country',
      label: 'Country',
      value: guess.country,
      status: guess.country === target.country
        ? 'exact'
        : (guess.continent === target.continent ? 'close' : 'miss')
    };

    const rkDiff = Math.abs(guess.rank - target.rank);
    const rkArrow = guess.rank === target.rank ? '' : (target.rank < guess.rank ? ' ▲' : ' ▼');
    const rankTile = {
      key: 'rank',
      label: 'Rank',
      value: '#' + guess.rank + rkArrow,
      status: rkDiff === 0 ? 'exact' : (rkDiff <= 15 ? 'close' : 'miss')
    };

    return [debutTile, membersTile, genderTile, genreTile, countryTile, rankTile];
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  const ID_TO_CODE = new Map();
  const CODE_TO_ID = new Map();
  for (const r of RAW_ROSTER) {
    const id = slugify(r[0]);
    const code = hashStr('tl:ag:v1:' + id).toString(36);
    ID_TO_CODE.set(id, code);
    CODE_TO_ID.set(code, id);
  }

  function dailyArtist(roster, dateStr) {
    if (!Array.isArray(roster) || !roster.length) return null;
    const cleanDate = String(dateStr || '2026-01-01');
    const idx = hashStr('tl:artist:daily:' + cleanDate) % roster.length;
    return roster[idx];
  }

  function createChallenge(baseUrl, { id = '', tries = 0, won = false } = {}) {
    const cleanUrl = String(baseUrl || '').split('#')[0];
    const cleanId = slugify(id);
    const code = ID_TO_CODE.get(cleanId) || (CODE_TO_ID.has(cleanId) ? cleanId : '');
    if (!cleanUrl || !code) return '';
    const resCode = won && tries >= 1 && tries <= 10 ? String(Math.floor(tries)) : 'x';
    return cleanUrl + '#artist=1.' + code + '.' + resCode;
  }

  function parseChallenge(raw) {
    let token = String(raw || '').trim();
    const hashIdx = token.indexOf('#artist=');
    if (hashIdx >= 0) token = token.slice(hashIdx + 8);
    else if (token.startsWith('artist=')) token = token.slice(7);
    else return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== '1') return null;
    const rawKey = parts[1];
    const resCode = parts[2];
    const id = CODE_TO_ID.get(rawKey) || (ID_TO_CODE.has(rawKey) ? rawKey : '');
    if (!id) return null;
    if (resCode !== 'x' && !/^(?:[1-9]|10)$/.test(resCode)) return null;
    return {
      version: 1,
      id,
      won: resCode !== 'x',
      tries: resCode === 'x' ? 0 : Number(resCode)
    };
  }

  function compareChallenge(friendWon, friendTries, yourWon, yourTries) {
    if (yourWon && !friendWon) return 'You solved it — your friend missed!';
    if (!yourWon && friendWon) return 'Your friend solved it in ' + friendTries + (friendTries === 1 ? ' try.' : ' tries.');
    if (!yourWon && !friendWon) return 'Both of you were stumped!';
    const diff = friendTries - yourTries;
    if (diff > 0) return 'You beat your friend by ' + diff + (diff === 1 ? ' try!' : ' tries!');
    if (diff < 0) return 'Solved ' + Math.abs(diff) + (Math.abs(diff) === 1 ? ' try' : ' tries') + ' after your friend.';
    return 'Tied at ' + yourTries + (yourTries === 1 ? ' try!' : ' tries!');
  }

  function pickClueHint(guesses, target) {
    if (!target) return null;
    const solvedKeys = new Set();
    for (const g of (guesses || [])) {
      for (const t of compare(g, target)) {
        if (t.status === 'exact') solvedKeys.add(t.key);
      }
    }
    const order = [
      ['genre', 'Genre', String(target.genre)],
      ['country', 'Country', String(target.country)],
      ['debut', 'Debut', String(target.debut)],
      ['members', 'Type', target.type === 'Group' ? `Group (${target.members})` : String(target.type)],
      ['gender', 'Gender', String(target.gender)],
      ['rank', 'Global Rank', `#${target.rank}`]
    ];
    const picked = order.find(([k]) => !solvedKeys.has(k)) || order[order.length - 1];
    return { kind: 'clue', key: picked[0], label: picked[1], value: picked[2] };
  }

  function nameHint(target) {
    if (!target || !target.name) return null;
    const trimmed = String(target.name).trim();
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const first = words[0].charAt(0).toUpperCase();
    let detail;
    if (words.length === 1) {
      detail = /^[A-Za-z]+$/.test(words[0]) ? `${words[0].length} letters` : '1 word';
    } else {
      detail = `${words.length} words`;
    }
    return { kind: 'name', key: 'name', label: 'Name', value: `Starts with "${first}" · ${detail}` };
  }

  function shareText({ mode = 'daily', day = '', guesses = [], target = null, won = false, url = '', challengeUrl = '', hintsUsed = 0 } = {}) {
    const rows = (guesses || []).map((g) => {
      const tiles = compare(g, target);
      return tiles.map((t) => (t.status === 'exact' ? '🟩' : t.status === 'close' ? '🟨' : '⬛')).join('');
    });
    const hCount = Math.max(0, Number(hintsUsed) || 0);
    const suffix = hCount ? ` · ${hCount} ${hCount === 1 ? 'hint' : 'hints'}` : '';
    const header = mode === 'daily' && day
      ? `TuneUp · Daily Artist · ${day} · ${won ? guesses.length + '/10' : 'X/10'}${suffix}`
      : `TuneUp · Artist Detective · ${won ? guesses.length + '/10' : 'X/10'}${suffix}`;
    const targetUrl = String(challengeUrl || '').trim() || String(url || '').split('#')[0];
    return [header, ...rows, targetUrl].filter(Boolean).join('\n');
  }

  const api = {
    MAX_TRIES: 10,
    HINT1_AFTER: 5,
    HINT2_AFTER: 7,
    ROSTER_SIZE: RAW_ROSTER.length,
    buildRoster,
    getArtistPhoto,
    compare,
    pickClueHint,
    nameHint,
    dailyArtist,
    createChallenge,
    parseChallenge,
    compareChallenge,
    shareText
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ArtistDetective = api;
})(typeof window === 'object' ? window : globalThis);
