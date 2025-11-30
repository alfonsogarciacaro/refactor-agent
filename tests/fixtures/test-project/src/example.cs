using System;
using System.Data.SqlClient;

namespace Example
{
    public class DataAccess
    {
        private SqlConnection connection;

        public void Connect()
        {
            connection = new SqlConnection("Server=localhost");
        }
    }
}
