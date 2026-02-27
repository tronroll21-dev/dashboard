SELECT
    FLOOR(JM."HANR005001" / 100) AS 年月,
    JH."HANR004AA07" AS 機種コード,
    SUM(JM."HANR005025") AS 金額,
    /* Use STUFF and FOR XML PATH to concatenate strings.
       The subquery filters for amounts >= 1,000,000 and 
       correlates with the outer group's keys.
    */
    STUFF((
        SELECT ',' + JH_SUB."HANR004A008"
        FROM "HAN10R005JUHACHUM" JM_SUB
        INNER JOIN "HAN10R004JUHACHUH" JH_SUB 
            ON JH_SUB."HANR004004" = JM_SUB."HANR005002"
            AND JH_SUB."HANR004005" = JM_SUB."HANR005003"
        WHERE JM_SUB."HANR005002" = 2
          /* Filter for records >= 1,000,000 */
          AND JM_SUB."HANR005025" >= 1000000
          /* Correlate with outer group keys */
          AND FLOOR(JM_SUB."HANR005001" / 100) = FLOOR(JM."HANR005001" / 100)
          AND JH_SUB."HANR004AA07" = JH."HANR004AA07"
          ORDER BY JM_SUB."HANR005025" DESC
        FOR XML PATH(''), TYPE
    ).value('.', 'NVARCHAR(MAX)'), 1, 1, '') AS 注文番号リスト
FROM "HAN10R005JUHACHUM" JM
INNER JOIN "HAN10R004JUHACHUH" JH ON JH."HANR004004" = JM."HANR005002"
    AND JH."HANR004005" = JM."HANR005003"
WHERE JM."HANR005002" = 2
GROUP BY FLOOR(JM."HANR005001" / 100), JH."HANR004AA07"
ORDER BY 年月, 機種コード