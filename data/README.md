`master_environmental_dataset.csv`: MindShift 3.0 challenge dataset (59,926 rows x 109 columns), committed here.

Rebuild the artifacts from it:

    cd ml-service && ./build_artifacts.sh ../data/master_environmental_dataset.csv

The prebuilt artifacts in `ml-service/artifacts/` come from this file, so `docker compose up` does not read it.
