"""Optional local-only downloader. Run from your own computer, not GitHub Actions.
No official materials are included in this script. SC-TOP retains copyright.
"""
import argparse, pathlib, urllib.request, urllib.parse, shutil, subprocess, sys
CATALOG = {
 'Novice': [('L','Part One'),('L','Part Two'),('L','Part Three'),('R','Part Four'),('R','Part Five')],
 'A': [('L','Picture Description'),('L','Single-round Dialogue'),('L','Multiple-round Dialogue'),('L','Dialogue'),('R','Sentence Comprehension'),('R','Picture Description'),('R','Gap Filling'),('R','Paragraph Completion'),('R','Reading Comprehension')],
 'B': [('L','Dialogue'),('L','Monologue'),('R','Gap Filling'),('R','Reading Comprehension')],
 'C': [('L','Dialogue'),('L','Monologue'),('R','Gap Filling'),('R','Reading Comprehension')],
}
BASE='https://tocfl.edu.tw/tocfl/assets/files/mock_database/'
def main():
 p=argparse.ArgumentParser();p.add_argument('--band',choices=[*CATALOG,'all'],default='Novice');p.add_argument('--output',type=pathlib.Path,default=pathlib.Path.home()/'Downloads'/'TOCFL-SCTOP');p.add_argument('--extract',action='store_true');args=p.parse_args()
 z=shutil.which('7z') or shutil.which('7z.exe') or next((str(x) for x in [pathlib.Path(r'C:\Program Files\7-Zip\7z.exe'),pathlib.Path(r'C:\Program Files (x86)\7-Zip\7z.exe')] if x.is_file()),None)
 fails=[]
 for band in (CATALOG if args.band=='all' else [args.band]):
  for skill,part in CATALOG[band]:
   dest=args.output/band/(skill+'_'+part);dest.mkdir(parents=True,exist_ok=True)
   prefix=('N' if band=='Novice' else band)+'_'+skill+'_'+part+'_'
   suffixes=['T.rar','Answer.xlsx']+(['MP3.rar','Listening Script.rar'] if skill=='L' else [])
   for suffix in suffixes:
    name=prefix+suffix; target=dest/name; tmp=target.with_suffix(target.suffix+'.partial');url=BASE+urllib.parse.quote(name)
    try:
     if not target.exists():
      print('Downloading',name,flush=True)
      with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'LearningLanguage-PersonalStudy/1.0'}),timeout=90) as r, tmp.open('wb') as f: shutil.copyfileobj(r,f)
      with tmp.open('rb') as f: head=f.read(8)
      if not (head.startswith(b'Rar!') if suffix.endswith('.rar') else head.startswith(b'PK')): raise ValueError('Unexpected file type; may be a server error.')
      tmp.replace(target)
     if args.extract and suffix.endswith('.rar'):
      if not z: print('7-Zip not installed. Extract manually:',target);continue
      folder=dest/suffix.replace('.rar','');folder.mkdir(exist_ok=True);subprocess.run([z,'x','-aos',str(target),'-o'+str(folder)],check=True)
    except Exception as e:
     tmp.unlink(missing_ok=True);fails.append((name,str(e)));print('FAILED:',name,e,file=sys.stderr)
 print('Local folder:',args.output)
 if fails:
  print(f'{len(fails)} failure(s). Verify source page and retry.');return 1
 return 0
if __name__=='__main__':sys.exit(main())
