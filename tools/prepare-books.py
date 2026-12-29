"""Keep native PDF text, pagination and outlines, reduce image payload for Foundry."""
from pathlib import Path
import sys
import fitz

def prepare(files, target):
    target.mkdir(exist_ok=True, parents=True)
    for file, name, count in zip(files, ['lands','journal','tales','chaos','core'],[16,160,178,218,337],strict=True):
        with fitz.open(file) as doc:
            assert len(doc)==count
            doc.set_metadata({})
            doc.del_xml_metadata()
            doc.scrub(attached_files=True,embedded_files=True,hidden_text=False,javascript=True,
                      metadata=True,redactions=False,remove_links=False,reset_responses=False,
                      reset_fields=False,thumbnails=True,xml_metadata=True)
            if name=="lands":doc.rewrite_images(dpi_threshold=140,dpi_target=125,quality=65,bitonal=False)
            path=target/(name+'.pdf')
            doc.save(path,garbage=2,deflate=True,use_objstms=1)
            with fitz.open(path) as test:
                assert len(test)==count and test.get_toc()==doc.get_toc()
                print(name,path.stat().st_size,flush=True)

if __name__=='__main__':
    prepare(sys.argv[1:],Path('Windows/witcher-expanded/books'))
